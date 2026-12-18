import { XMLParser } from "fast-xml-parser";
import { dataPath, readJsonFile, writeJsonAtomic } from "./config.ts";
import { FOCUS_LENS_META } from "./sources.ts";
import type {
  FocusLens,
  GroundedSource,
  HistoricalBackfillSnapshot,
  IntelligenceBrief,
  LanguageCode,
  NegativeSpaceSnapshot,
  WireSnapshot,
} from "./types.ts";

const BRIEF_CACHE_TTL_MS = 20 * 60 * 1000;
const BRIEF_CACHE_PATH = dataPath("brief-cache.json");
const LLM_TIMEOUT_MS = 180_000;

interface LlmProvider {
  name: string;
  baseUrl: string;
  model: string;
  fallbackModels: string[];
  apiKey?: string;
  anonymous: boolean;
}

export interface LlmStatus {
  provider: string;
  model: string;
  free: boolean;
  anonymous: boolean;
  fallbackModels: string[];
}

/**
 * Resolve a free, OpenAI-compatible chat provider.
 * Order: explicit LLM_* overrides -> Groq key -> OpenRouter key -> Gemini key -> Kilo Gateway (anonymous, no key).
 */
export function resolveProvider(): LlmProvider {
  const customBase = process.env.LLM_BASE_URL?.trim();
  const customModel = process.env.LLM_MODEL?.trim();
  if (customBase && customModel) {
    return {
      name: process.env.LLM_PROVIDER?.trim() || "custom",
      baseUrl: customBase.replace(/\/+$/, ""),
      model: customModel,
      fallbackModels: [],
      apiKey: process.env.LLM_API_KEY?.trim() || undefined,
      anonymous: !process.env.LLM_API_KEY?.trim(),
    };
  }

  if (process.env.GROQ_API_KEY?.trim()) {
    return {
      name: "groq",
      baseUrl: "https://api.groq.com/openai/v1",
      model: customModel || "openai/gpt-oss-120b",
      fallbackModels: ["openai/gpt-oss-20b", "qwen/qwen3.8-27b"],
      apiKey: process.env.GROQ_API_KEY.trim(),
      anonymous: false,
    };
  }

  if (process.env.OPENROUTER_API_KEY?.trim()) {
    return {
      name: "openrouter",
      baseUrl: "https://openrouter.ai/api/v1",
      model: customModel || "z-ai/glm-latest:free",
      fallbackModels: ["google/gemma-4-31b-it:free", "openrouter/free"],
      apiKey: process.env.OPENROUTER_API_KEY.trim(),
      anonymous: false,
    };
  }

  if (process.env.GEMINI_API_KEY?.trim()) {
    return {
      name: "gemini-free",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      model: customModel || "gemini-2.5-flash",
      fallbackModels: ["gemini-2.5-flash-lite"],
      apiKey: process.env.GEMINI_API_KEY.trim(),
      anonymous: false,
    };
  }

  // Default: Kilo Gateway free models. Anonymous use is allowed (no key, no card).
  return {
    name: "kilo-free",
    baseUrl: "https://ai-gateway.kilo.ai/api/v1",
    model: customModel || "upstage/solar-mini-4-5-free",
    fallbackModels: [
      "z-ai/glm-5.3:free",
      "nvidia/nemotron-3.5-lightning:free",
      "kilo-auto/free",
    ],
    apiKey: process.env.KILO_API_KEY?.trim() || undefined,
    anonymous: !process.env.KILO_API_KEY?.trim(),
  };
}

export function getLlmStatus(): LlmStatus {
  const p = resolveProvider();
  return {
    provider: p.name,
    model: p.model,
    free: true,
    anonymous: p.anonymous,
    fallbackModels: p.fallbackModels,
  };
}

function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() ?? trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error("LLM response did not contain valid JSON.");
  }
}

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

async function postChatCompletion(params: {
  provider: LlmProvider;
  model: string;
  messages: ChatMessage[];
  responseFormat?: unknown;
  temperature?: number;
  timeoutMs?: number;
}): Promise<{ content: string; raw: unknown }> {
  const { provider, model, messages, responseFormat, temperature = 0.2, timeoutMs = LLM_TIMEOUT_MS } =
    params;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "User-Agent": "HorusLens/1.0",
    };
    if (provider.apiKey) headers.Authorization = `Bearer ${provider.apiKey}`;
    if (provider.name === "openrouter") {
      headers["HTTP-Referer"] = "https://horuslens.local";
      headers["X-Title"] = "Horus Lens";
    }

    const body: Record<string, unknown> = {
      model,
      messages,
      temperature,
      stream: false,
    };
    if (responseFormat) body.response_format = responseFormat;

    const res = await fetch(`${provider.baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const text = await res.text();
    if (!res.ok) {
      const err = new Error(`LLM HTTP ${res.status}: ${text.slice(0, 400)}`);
      (err as Error & { status?: number }).status = res.status;
      throw err;
    }

    let parsed: {
      choices?: Array<{ message?: { content?: string | null } }>;
    };
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error(`LLM returned non-JSON body: ${text.slice(0, 200)}`);
    }

    const content = parsed.choices?.[0]?.message?.content?.trim() ?? "";
    if (!content) {
      throw new Error("LLM returned an empty message.");
    }
    return { content, raw: parsed };
  } finally {
    clearTimeout(timer);
  }
}

async function requestWithFallback(params: {
  messages: ChatMessage[];
  schema?: { name: string; schema: Record<string, unknown> };
  temperature?: number;
  timeoutMs?: number;
}): Promise<string> {
  const provider = resolveProvider();
  const models = [provider.model, ...provider.fallbackModels.filter((m) => m !== provider.model)];
  let lastError: unknown = null;

  for (const model of models) {
    try {
      if (params.schema) {
        const strictFormat = {
          type: "json_schema",
          json_schema: {
            name: params.schema.name,
            strict: true,
            schema: params.schema.schema,
          },
        };
        try {
          const r = await postChatCompletion({
            provider,
            model,
            messages: params.messages,
            responseFormat: strictFormat,
            temperature: params.temperature,
            timeoutMs: params.timeoutMs,
          });
          return r.content;
        } catch (err) {
          const status = (err as { status?: number }).status;
          const msg = err instanceof Error ? err.message : "";
          const schemaRejected =
            status === 400 ||
            status === 422 ||
            /response_format|json_schema|schema|strict/i.test(msg);
          if (!schemaRejected) throw err;

          // Fallback 1: JSON object mode with schema described in the prompt.
          const schemaHint = `\n\nReturn ONLY a JSON object that matches this JSON Schema:\n${JSON.stringify(
            params.schema.schema
          )}`;
          const withHint = params.messages.map((m, idx) =>
            idx === params.messages.length - 1 ? { ...m, content: m.content + schemaHint } : m
          );
          try {
            const r = await postChatCompletion({
              provider,
              model,
              messages: withHint,
              responseFormat: { type: "json_object" },
              temperature: params.temperature,
              timeoutMs: params.timeoutMs,
            });
            return r.content;
          } catch {
            // Fallback 2: plain text, extract JSON from the reply.
            const r = await postChatCompletion({
              provider,
              model,
              messages: withHint,
              temperature: params.temperature,
              timeoutMs: params.timeoutMs,
            });
            return r.content;
          }
        }
      }

      const r = await postChatCompletion({
        provider,
        model,
        messages: params.messages,
        temperature: params.temperature,
        timeoutMs: params.timeoutMs,
      });
      return r.content;
    } catch (err) {
      lastError = err;
      const status = (err as { status?: number }).status;
      const retryable = !status || status === 429 || status >= 500 || status === 404;
      if (!retryable) break;
    }
  }

  throw lastError instanceof Error ? lastError : new Error("LLM request failed.");
}

export async function chatText(params: {
  system?: string;
  user: string;
  temperature?: number;
  timeoutMs?: number;
}): Promise<string> {
  const messages: ChatMessage[] = [];
  if (params.system) messages.push({ role: "system", content: params.system });
  messages.push({ role: "user", content: params.user });
  return requestWithFallback({
    messages,
    temperature: params.temperature,
    timeoutMs: params.timeoutMs,
  });
}

export async function chatJson<T>(params: {
  system?: string;
  user: string;
  schemaName: string;
  schema: Record<string, unknown>;
  temperature?: number;
  timeoutMs?: number;
}): Promise<T> {
  const messages: ChatMessage[] = [];
  if (params.system) messages.push({ role: "system", content: params.system });
  messages.push({ role: "user", content: params.user });
  const content = await requestWithFallback({
    messages,
    schema: { name: params.schemaName, schema: params.schema },
    temperature: params.temperature,
    timeoutMs: params.timeoutMs,
  });
  return extractJson(content) as T;
}

// ---------------------------------------------------------------------------
// Brief cache
// ---------------------------------------------------------------------------

const briefCache = new Map<string, { expiresAt: number; data: IntelligenceBrief }>();

function hydrateDiskCache() {
  const parsed = readJsonFile<Record<string, { expiresAt: number; data: IntelligenceBrief }>>(
    BRIEF_CACHE_PATH,
    {}
  );
  const now = Date.now();
  for (const [k, v] of Object.entries(parsed)) {
    if (v && typeof v.expiresAt === "number" && v.expiresAt > now && v.data) {
      briefCache.set(k, v);
    }
  }
}

function persistDiskCache() {
  const obj: Record<string, { expiresAt: number; data: IntelligenceBrief }> = {};
  const now = Date.now();
  for (const [k, v] of briefCache.entries()) {
    if (v.expiresAt > now) obj[k] = v;
  }
  writeJsonAtomic(BRIEF_CACHE_PATH, obj);
}

hydrateDiskCache();

export function getLatestCachedBrief(): IntelligenceBrief | null {
  const now = Date.now();
  let newest: { expiresAt: number; data: IntelligenceBrief } | null = null;
  for (const entry of briefCache.values()) {
    if (entry.expiresAt > now) {
      if (!newest || entry.expiresAt > newest.expiresAt) {
        newest = entry;
      }
    }
  }
  return newest ? { ...newest.data, cached: true } : null;
}

// ---------------------------------------------------------------------------
// Digests
// ---------------------------------------------------------------------------

function displayTitle(d: { title: string; titleEn?: string }): string {
  return d.titleEn?.trim() || d.title;
}

function displaySummary(d: { summary: string; summaryEn?: string }): string {
  return d.summaryEn?.trim() || d.summary;
}

function buildWireDigest(snapshot: WireSnapshot, activeLanguages?: LanguageCode[]): string {
  const allowed = activeLanguages?.length ? new Set(activeLanguages) : null;
  const byLang = new Map<LanguageCode, string[]>();

  for (const d of snapshot.dispatches) {
    if (allowed && !allowed.has(d.language)) continue;
    const list = byLang.get(d.language) ?? [];
    if (list.length < 10) {
      const summary = displaySummary(d);
      const cleanSummary = summary ? ` — ${summary.slice(0, 110)}` : "";
      const original =
        d.language !== "EN" && d.titleEn && d.titleEn !== d.title
          ? ` [original ${d.language}: ${d.title.slice(0, 100)}]`
          : "";
      list.push(
        `[${d.sector} | ${d.sourceName} | ${d.publishedAt.slice(0, 16)}] ${displayTitle(d)}${cleanSummary}${original}`
      );
      byLang.set(d.language, list);
    }
  }

  const sections: string[] = [];
  for (const [lang, items] of byLang.entries()) {
    sections.push(`=== BUREAU ${lang} (${items.length} dispatches) ===\n${items.join("\n")}`);
  }
  return sections.join("\n\n");
}

function buildWakeDigest(signals?: NegativeSpaceSnapshot): string {
  if (!signals) return "";
  const lines: string[] = [];
  const air = signals.airspaceSummary;
  lines.push(
    `AIRSPACE WAKES (adsb.lol live): ${air.totalMilitary} military transponders, ${air.totalLaddMasked} LADD privacy-masked flights | Tankers=${air.tankersActive}, ISR/AWACS=${air.isrActive}, Heavy Airlift=${air.airliftActive}`
  );
  for (const t of air.byTheater.slice(0, 6)) {
    lines.push(
      `  - Theater ${t.theater}: ${t.count} tracks (Tankers: ${t.tankers}, ISR: ${t.isr}, LADD: ${t.ladd})`
    );
  }

  if (signals.tracker) {
    if (signals.tracker.convergentAnomalies.length > 0) {
      lines.push("DETERMINISTIC MULTI-DOMAIN CONVERGENCE ALERTS:");
      for (const c of signals.tracker.convergentAnomalies) {
        lines.push(`  - [${c.severity}] ${c.title}: ${c.evidence.join(" | ")}`);
      }
    }
    if (signals.tracker.blipOffEvents.length > 0) {
      lines.push("MID-AIR TRANSPONDER BLIP-OFFS (vanished above 3000ft):");
      for (const b of signals.tracker.blipOffEvents.slice(0, 6)) {
        lines.push(
          `  - ${b.callsign} (${b.aircraftType}, ${b.missionClass}) vanished in ${b.theater} at ${b.lastAltitudeFt}ft (${b.goneSinceMinutes}m ago)`
        );
      }
    }
    if (signals.tracker.orbitEvents.length > 0) {
      lines.push("SUSTAINED HOLDING / RACETRACK ORBITS:");
      for (const o of signals.tracker.orbitEvents.slice(0, 6)) {
        lines.push(
          `  - ${o.callsign} (${o.aircraftType}, ${o.missionClass}) orbiting in ${o.theater} (${o.cumulativeTurnDeg} deg turn over ${o.durationMinutes}m)`
        );
      }
    }
    if (signals.tracker.silenceSpikes.length > 0) {
      lines.push("BUREAU VELOCITY SILENCE SPIKES:");
      for (const s of signals.tracker.silenceSpikes) {
        lines.push(
          `  - ${s.sourceName} (${s.language}) dropped ${s.dropPercent}% (${s.currentCount} vs baseline ${s.baselineMedian})`
        );
      }
    }
  }

  if (signals.internetBlackouts.length > 0) {
    lines.push("INTERNET BLACKOUT CRATERS (IODA + RIPEstat BGP):");
    for (const b of signals.internetBlackouts.slice(0, 8)) {
      const ripe = b.ripeVerified
        ? ` | RIPE BGP: ${b.ripeVerified.visibilityStatus} (${b.ripeVerified.announcedPrefixesV4} v4 prefixes, ${b.ripeVerified.risPeersSeeing} RIS peers)`
        : "";
      lines.push(
        `  - [${b.level.toUpperCase()}] ${b.entityName} (${b.datasource}) dropped ${b.dropPercent}% (${b.currentValue} vs baseline ${b.baselineValue})${ripe}`
      );
    }
  }

  if (signals.wikiPreTremors.length > 0) {
    lines.push("WIKIMEDIA CROSS-LINGUAL ATTENTION SPIKES (Top Views):");
    const byLang = new Map<string, string[]>();
    for (const w of signals.wikiPreTremors) {
      const list = byLang.get(w.language) ?? [];
      if (list.length < 3) {
        const label = w.articleEn && w.articleEn !== w.article ? `${w.articleEn} (${w.article})` : w.article;
        list.push(`${label} (${w.views.toLocaleString()} views)`);
        byLang.set(w.language, list);
      }
    }
    for (const [lang, items] of byLang.entries()) {
      lines.push(`  - [${lang}] ${items.join(", ")}`);
    }
  }

  if (signals.macroIndicators && signals.macroIndicators.length > 0) {
    lines.push("SOCIOECONOMIC MACRO, LIQUIDITY PLUMBING, YIELDS & SEC 8-K TELEMETRY:");
    for (const m of signals.macroIndicators) {
      const zTag = typeof m.zScore === "number" ? ` [20d z=${m.zScore >= 0 ? "+" : ""}${m.zScore}σ]` : "";
      lines.push(
        `  - [${m.stressLevel}] ${m.label} (${m.symbol}): ${m.value} ${m.unit}${zTag} — ${m.detail}`
      );
    }
  }

  if (signals.macroLeadLag && signals.macroLeadLag.length > 0) {
    lines.push("60-DAY STATISTICAL LEAD-LAG MACRO CORRELATIONS:");
    for (const ll of signals.macroLeadLag) {
      lines.push(`  - ${ll.interpretation}`);
    }
  }

  if (signals.secCorporatePulse) {
    const sp = signals.secCorporatePulse;
    lines.push(
      `SEC EDGAR 8-K STRESS CLAUSE VELOCITY (${sp.queryTerms}): ${sp.window7dCount} filings in 7d vs ${sp.baselineWeeklyAvg}/wk prior avg (${sp.velocityDeltaPct >= 0 ? "+" : ""}${sp.velocityDeltaPct}%)`
    );
    for (const f of sp.topRecentFilings.slice(0, 4)) {
      lines.push(`  - ${f.fileDate} ${f.entity} (${f.form} Items: ${f.items.join(",") || "8-K"})`);
    }
  }

  if (signals.macroReturnCones && signals.macroReturnCones.length > 0) {
    lines.push("10-YEAR EMPIRICAL FORWARD RETURN CONES (Next 30-Day Regime Conditional Odds):");
    for (const c of signals.macroReturnCones) {
      lines.push(
        `  - ${c.symbol} (${c.label}) [${c.triggerCondition}, n=${c.historicalSamples}]: Median ${
          c.medianNext30dPct >= 0 ? "+" : ""
        }${c.medianNext30dPct}% (IQR ${c.p25Next30dPct >= 0 ? "+" : ""}${c.p25Next30dPct}%..${
          c.p75Next30dPct >= 0 ? "+" : ""
        }${c.p75Next30dPct}%, ${c.positiveRatePct}% positive)`
      );
    }
  }

  if (signals.gpsJammingWakes && signals.gpsJammingWakes.length > 0) {
    lines.push("GNSS ACCURACY DEGRADATION (ADSB NACp 1-5 or recent GPS lock loss; NACp=0 means no accuracy data, not jamming):");
    for (const j of signals.gpsJammingWakes.slice(0, 8)) {
      lines.push(
        `  - [${j.severity}] ${j.callsign} (${j.aircraftType}) in ${j.theater} at (${j.lat.toFixed(2)}, ${j.lon.toFixed(2)}) · NACp=${j.nacP ?? "?"}, NIC=${j.nic ?? "?"}`
      );
    }
  }

  if (signals.maritimeChokepoints && signals.maritimeChokepoints.length > 0) {
    lines.push("MARITIME CHOKEPOINT SEA-STATE (Open-Meteo Marine):");
    for (const m of signals.maritimeChokepoints) {
      lines.push(
        `  - ${m.name} (${m.corridor}): ${m.seaState} · Wave ${m.waveHeightM}m (wind-wave ${m.windWaveM}m) · Current ${m.currentVelocityMs} m/s`
      );
    }
  }

  if (signals.cyberExploitPulse) {
    const cy = signals.cyberExploitPulse;
    lines.push(
      `CISA KEV ZERO-DAYS & SEC ITEM 1.05 CYBER: ${cy.recent10dKevCount} KEVs added in 10d (${cy.ransomwareLinkedCount} ransomware-linked, ${cy.totalCatalogCount} catalog total) | ${cy.secItem105Count30d} SEC 8-K Item 1.05 filings in 30d`
    );
    for (const cv of cy.topRecentCves.slice(0, 4)) {
      lines.push(`  - ${cv.dateAdded} ${cv.cveId}: ${cv.vendor} ${cv.product} (Ransomware: ${cv.ransomwareUse})`);
    }
  }

  if (signals.geophysicalWakes.length > 0) {
    lines.push("GEOPHYSICAL / AIRSPACE SIGMET / SPACE WEATHER WAKES:");
    for (const g of signals.geophysicalWakes.slice(0, 10)) {
      lines.push(`  - [${g.domain}] ${g.title} — ${g.detail}`);
    }
  }

  return lines.join("\n");
}

function buildHistoricalDigest(
  signals?: NegativeSpaceSnapshot,
  backfill?: HistoricalBackfillSnapshot | null
): string {
  const lines: string[] = [];

  const tracker = signals?.tracker;
  if (tracker) {
    if (tracker.corpusStats && tracker.corpusStats.totalEvents > 0) {
      lines.push(
        `PRE-INDEXED HISTORICAL CORPUS MEMORY: ${tracker.corpusStats.totalEvents} dated world events indexed across ${tracker.corpusStats.daysIndexed} days (${tracker.corpusStats.oldestDate ?? "?"} to ${tracker.corpusStats.newestDate ?? "?"}) + ${tracker.corpusStats.archetypesCount} multi-domain strategic archetypes.`
      );
    }

    if (tracker.precedentMatches && tracker.precedentMatches.length > 0) {
      lines.push("STRUCTURAL PRECEDENT ANALOGS MATCHED AGAINST LIVE WORLD:");
      for (const pm of tracker.precedentMatches.slice(0, 5)) {
        lines.push(
          `  - [${pm.similarityScore}% match | ${pm.historicalWindow} | ${pm.corridor}] ${pm.historicalTitle}`
        );
        lines.push(`      Shared relative points: ${pm.sharedRelativePoints.join(" ; ")}`);
        lines.push(`      Delta today: ${pm.divergentDeltaToday}`);
        lines.push(`      Historical outcome: ${pm.historicalOutcome}`);
        lines.push(`      Angle projection seed: ${pm.projectedAngleSeed}`);
      }
    }

    if (tracker.noveltyAlerts && tracker.noveltyAlerts.length > 0) {
      lines.push("UNCHARTED NOVEL ANOMALIES / DIALECT GAPS (Low/Zero historical match — coin operational vocabulary if needed):");
      for (const na of tracker.noveltyAlerts) {
        lines.push(
          `  - [Novelty ${na.noveltyScore}% | Corpus Co-Occurrences: ${na.corpusCoOccurrences}] ${na.title}`
        );
        lines.push(`      Axes: ${na.observedAxes.join(", ")} | Signature: ${na.rawTelemetrySignature.join(" | ")}`);
        lines.push(`      Why standard vocabulary fails: ${na.vocabularyGapReason}`);
        if (na.matchedLearnedDialect) {
          lines.push(
            `      Previously Coined Horus Term: "${na.matchedLearnedDialect.term}" (${na.matchedLearnedDialect.definition})`
          );
        }
      }
    }

    if (tracker.learnedDialects && tracker.learnedDialects.length > 0) {
      lines.push("HORUS LEARNED OPERATIONAL DIALECT GLOSSARY (Reuse when signature recurs):");
      for (const ld of tracker.learnedDialects.slice(0, 10)) {
        lines.push(`  - "${ld.coinedTerm}" [${ld.signatureAxes.join("+")}]: ${ld.plainDefinition}`);
      }
    }

    if (tracker.macroChains && tracker.macroChains.length > 0) {
      lines.push("CROSS-TEMPORAL MACRO ESCALATION CHAINS (Anomalies linked over time):");
      for (const c of tracker.macroChains) {
        lines.push(`  - [${c.severity}] ${c.title}: ${c.synthesis}`);
        for (const le of c.linkedEvents.slice(0, 4)) {
          lines.push(`      * ${le.date} [${le.kind}]: ${le.summary.slice(0, 140)}`);
        }
      }
    }
  }

  if (backfill) {
    if (backfill.worldEvents.length > 0) {
      lines.push(`HISTORICAL WORLD CHRONOLOGY (last ${backfill.daysCovered} days, sample):`);
      for (const ev of backfill.worldEvents.slice(0, 18)) {
        lines.push(`  - ${ev.date} [${ev.corridor} | ${ev.category}]: ${ev.summary.slice(0, 170)}`);
      }
    }
    if (backfill.recurringBlackouts.length > 0) {
      lines.push("7-DAY RECURRING IODA BLACKOUTS:");
      for (const r of backfill.recurringBlackouts.slice(0, 6)) {
        lines.push(`  - ${r.entityName}: ${r.hitCount} outage hits over 7d (max drop -${r.maxDropPercent}%)`);
      }
    }
    if (backfill.wikiAccelerations.length > 0) {
      lines.push("7-DAY SUSTAINED NON-ENGLISH WIKIPEDIA ACCELERATIONS:");
      for (const w of backfill.wikiAccelerations.slice(0, 10)) {
        lines.push(
          `  - [${w.language}] ${w.article} (${w.daysInTop}d in top, peak ${w.peakViews.toLocaleString()} views)`
        );
      }
    }
  }

  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Free grounded cross-check (Google News RSS + Wikipedia API, no key)
// ---------------------------------------------------------------------------

const rssParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  parseTagValue: false,
  trimValues: true,
});

function asArray<T>(value: T | T[] | undefined | null): T[] {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

function textOf(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "#text" in (value as Record<string, unknown>)) {
    return String((value as Record<string, unknown>)["#text"] ?? "");
  }
  return "";
}

async function fetchWithTimeout(url: string, timeoutMs = 10_000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "HorusLens/1.0 (osint@horuslens.org)" },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchGoogleNewsForQuery(query: string): Promise<GroundedSource[]> {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) return [];
  const xml = await res.text();
  const parsed = rssParser.parse(xml) as {
    rss?: { channel?: { item?: unknown } };
  };
  const items = asArray(parsed.rss?.channel?.item).slice(0, 8);
  const sources: GroundedSource[] = [];
  for (const item of items) {
    const rec = item as Record<string, unknown>;
    const title = textOf(rec.title);
    const link = textOf(rec.link);
    if (!title || !/^https?:\/\//i.test(link)) continue;
    sources.push({ title, url: link });
  }
  return sources;
}

async function fetchWikipediaForQuery(query: string): Promise<{ memo: string; sources: GroundedSource[] }> {
  const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    query
  )}&format=json&srlimit=4`;
  const searchRes = await fetchWithTimeout(searchUrl);
  if (!searchRes.ok) return { memo: "", sources: [] };
  const searchData = (await searchRes.json()) as {
    query?: { search?: Array<{ title?: string }> };
  };
  const titles = (searchData.query?.search ?? []).map((s) => s.title).filter(Boolean) as string[];
  if (titles.length === 0) return { memo: "", sources: [] };

  const extractUrl = `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&exintro=1&format=json&titles=${encodeURIComponent(
    titles.join("|")
  )}`;
  const extractRes = await fetchWithTimeout(extractUrl);
  if (!extractRes.ok) return { memo: "", sources: [] };
  const extractData = (await extractRes.json()) as {
    query?: { pages?: Record<string, { title?: string; extract?: string }> };
  };
  const pages = Object.values(extractData.query?.pages ?? {});
  const lines: string[] = [];
  const sources: GroundedSource[] = [];
  for (const p of pages) {
    if (!p.title || !p.extract) continue;
    lines.push(`${p.title}: ${p.extract.replace(/\s+/g, " ").slice(0, 420)}`);
    sources.push({
      title: p.title,
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, "_"))}`,
    });
  }
  return { memo: lines.join("\n"), sources };
}

async function runGroundedCrossCheck(
  focusLens: FocusLens,
  customQuery?: string
): Promise<{ summaryText: string; sources: GroundedSource[] }> {
  const lens = FOCUS_LENS_META[focusLens];
  const target = customQuery?.trim() ? `${customQuery.trim()} ${lens.label}` : lens.searchHint;

  const [newsRes, wikiRes] = await Promise.allSettled([
    fetchGoogleNewsForQuery(target),
    fetchWikipediaForQuery(target),
  ]);

  const newsSources = newsRes.status === "fulfilled" ? newsRes.value : [];
  const wiki = wikiRes.status === "fulfilled" ? wikiRes.value : { memo: "", sources: [] };

  const lines: string[] = [];
  if (newsSources.length > 0) {
    lines.push("LIVE NEWS SEARCH RESULTS (Google News RSS):");
    for (const s of newsSources) {
      lines.push(`- ${s.title} (${s.url})`);
    }
  }
  if (wiki.memo) {
    lines.push("ENCYCLOPEDIC CONTEXT (Wikipedia):");
    lines.push(wiki.memo);
  }

  const seen = new Set<string>();
  const sources: GroundedSource[] = [];
  for (const s of [...newsSources, ...wiki.sources]) {
    if (seen.has(s.url)) continue;
    seen.add(s.url);
    sources.push(s);
  }

  return { summaryText: lines.join("\n"), sources: sources.slice(0, 12) };
}

// ---------------------------------------------------------------------------
// Structured brief schema
// ---------------------------------------------------------------------------

const ALL_LANG_CODES: LanguageCode[] = [
  "EN",
  "FR",
  "DE",
  "ES",
  "AR",
  "RU",
  "ZH",
  "JA",
  "KO",
  "TR",
  "HI",
  "ID",
  "PT",
  "IT",
  "UK",
  "FA",
  "HE",
];

const BRIEF_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    executiveThesis: {
      type: "string",
      description:
        "A crisp 2-3 sentence synthesis of the highest-signal cross-lingual divergence, negative-space wakes, and what is currently unstated across global feeds.",
    },
    omissions: {
      type: "array",
      description:
        "3 to 4 structural omissions: stories prominent in some language bureaus but conspicuously absent or downplayed in others. reportingBureaus and silentBureaus must not overlap: reportingBureaus lists languages that cover the topic, silentBureaus lists languages that do not. Use only languages that have dispatches in the provided wire digest.",
      items: {
        type: "object",
        properties: {
          topic: { type: "string" },
          reportingBureaus: {
            type: "array",
            items: { type: "string", enum: ALL_LANG_CODES },
          },
          silentBureaus: {
            type: "array",
            items: { type: "string", enum: ALL_LANG_CODES },
          },
          whatIsReported: { type: "string" },
          whatIsOmitted: { type: "string" },
          omissionSignificance: { type: "string" },
          confidence: { type: "string", enum: ["High", "Medium", "Low"] },
        },
        required: [
          "topic",
          "reportingBureaus",
          "silentBureaus",
          "whatIsReported",
          "whatIsOmitted",
          "omissionSignificance",
          "confidence",
        ],
        additionalProperties: false,
      },
    },
    adjacentAnomalies: {
      type: "array",
      description:
        "3 to 4 adjacent reporting anomalies: seemingly mundane technical, logistics, airspace/telecom wake, regulatory, or regional items that corroborate or contradict larger claims.",
      items: {
        type: "object",
        properties: {
          headline: { type: "string" },
          adjacentIndicators: { type: "array", items: { type: "string" } },
          languagesInvolved: {
            type: "array",
            items: { type: "string", enum: ALL_LANG_CODES },
          },
          divergenceMechanism: { type: "string" },
          whyItMatters: { type: "string" },
        },
        required: [
          "headline",
          "adjacentIndicators",
          "languagesInvolved",
          "divergenceMechanism",
          "whyItMatters",
        ],
        additionalProperties: false,
      },
    },
    forwardAngles: {
      type: "array",
      description:
        "3 forward trajectories inferred from omissions and adjacent signals over 7-Day, 14-Day, and 30-Day horizons with concrete watch indicators. Each watchIndicators entry must include a numeric comparison (for example 'USD/JPY < 160.00', 'US 30Y > 5.50%', 'SEC 8-K stress clauses > 350/7d', 'BDRY > 16.0', 'IODA dark ASNs > 3') whenever a live benchmark exists, so the prediction ledger can verify it.",
      items: {
        type: "object",
        properties: {
          horizon: { type: "string", enum: ["7-Day", "14-Day", "30-Day"] },
          trajectoryTitle: { type: "string" },
          inferredMechanism: { type: "string" },
          watchIndicators: { type: "array", items: { type: "string" } },
          confidence: { type: "string", enum: ["High", "Medium", "Low"] },
        },
        required: ["horizon", "trajectoryTitle", "inferredMechanism", "watchIndicators", "confidence"],
        additionalProperties: false,
      },
    },
    signalMatrix: {
      type: "array",
      description:
        "5 to 6 cross-lingual narrative rows showing coverage presence, absence, and framing delta across the language bureaus.",
      items: {
        type: "object",
        properties: {
          narrative: { type: "string" },
          languagesPresent: {
            type: "array",
            items: { type: "string", enum: ALL_LANG_CODES },
          },
          languagesAbsent: {
            type: "array",
            items: { type: "string", enum: ALL_LANG_CODES },
          },
          framingDelta: { type: "string" },
          asymmetryLevel: { type: "string", enum: ["High", "Moderate", "Low"] },
        },
        required: ["narrative", "languagesPresent", "languagesAbsent", "framingDelta", "asymmetryLevel"],
        additionalProperties: false,
      },
    },
    precedentAnalogs: {
      type: "array",
      description:
        "2 to 3 historical precedent mappings: compare today's structural signature to a matched historical pattern using its relative points, then infer a NEW angle based on what differs today.",
      items: {
        type: "object",
        properties: {
          historicalPrecedent: { type: "string" },
          historicalWindow: { type: "string" },
          sharedRelativePoints: { type: "array", items: { type: "string" } },
          deltaInTodaysSignal: { type: "string" },
          inferredNewAngle: { type: "string" },
        },
        required: [
          "historicalPrecedent",
          "historicalWindow",
          "sharedRelativePoints",
          "deltaInTodaysSignal",
          "inferredNewAngle",
        ],
        additionalProperties: false,
      },
    },
    novelPhenomena: {
      type: "array",
      description:
        "1 to 3 uncharted or novel cross-domain anomalies that lack an adequate historical label or standard news dialect. Coin a crisp operational term and define its mechanics clearly.",
      items: {
        type: "object",
        properties: {
          anomalyCluster: { type: "string" },
          whyStandardDialectFails: { type: "string" },
          coinedOperationalTerm: { type: "string" },
          plainDefinition: { type: "string" },
          structuralMechanics: { type: "string" },
          watchIndicators: { type: "array", items: { type: "string" } },
        },
        required: [
          "anomalyCluster",
          "whyStandardDialectFails",
          "coinedOperationalTerm",
          "plainDefinition",
          "structuralMechanics",
          "watchIndicators",
        ],
        additionalProperties: false,
      },
    },
  },
  required: [
    "executiveThesis",
    "omissions",
    "adjacentAnomalies",
    "forwardAngles",
    "signalMatrix",
    "precedentAnalogs",
    "novelPhenomena",
  ],
  additionalProperties: false,
};

export async function generateIntelligenceBrief(params: {
  snapshot: WireSnapshot;
  signalsSnapshot?: NegativeSpaceSnapshot;
  historicalBackfill?: HistoricalBackfillSnapshot | null;
  focusLens: FocusLens;
  customQuery?: string;
  useLiveSearch?: boolean;
  activeLanguages?: LanguageCode[];
  forceRefresh?: boolean;
}): Promise<IntelligenceBrief> {
  const {
    snapshot,
    signalsSnapshot,
    historicalBackfill,
    focusLens,
    customQuery,
    useLiveSearch = false,
    activeLanguages,
    forceRefresh = false,
  } = params;

  const langKey = activeLanguages?.length ? [...activeLanguages].sort().join(",") : "ALL";
  const histKey = historicalBackfill ? historicalBackfill.fetchedAt.slice(0, 13) : "0";
  const cacheKey = `${focusLens}::${(customQuery ?? "").trim().toLowerCase()}::${useLiveSearch}::${langKey}::${histKey}`;

  if (!forceRefresh) {
    const hit = briefCache.get(cacheKey);
    if (hit && Date.now() < hit.expiresAt) {
      return { ...hit.data, cached: true };
    }
  }

  const provider = resolveProvider();
  const lensMeta = FOCUS_LENS_META[focusLens];
  const wireDigest = buildWireDigest(snapshot, activeLanguages);
  const wakeDigest = buildWakeDigest(signalsSnapshot);
  const historicalDigest = buildHistoricalDigest(signalsSnapshot, historicalBackfill);

  let groundedMemo = "";
  let groundedSources: GroundedSource[] = [];

  if (useLiveSearch) {
    try {
      const grounded = await runGroundedCrossCheck(focusLens, customQuery);
      groundedMemo = grounded.summaryText;
      groundedSources = grounded.sources;
    } catch (err) {
      console.warn("Grounded cross-check warning:", err instanceof Error ? err.message : err);
    }
  }

  const systemInstruction = `You are Horus Lens, an analytical cross-lingual, socioeconomic, negative-space, and longitudinal intelligence engine.
Core Premise: Political and kinetic headlines are often downstream surface effects; capital flows, sovereign debt pressure, central bank liquidity, freight bottlenecks, commodity repricing, and corporate SEC/regulatory disclosures drive reality beneath the headlines.
Non-English dispatches are translated to English for you; the original language is shown in brackets. Compare reporting across multilingual news, central bank (Fed/ECB/BoJ), SEC 8-K corporate filing, freight/supply-chain, and financial wires alongside live physical/digital wake telemetry (military/LADD airspace orbits, blip-offs, IODA/RIPEstat BGP blackouts) AND live commodity/rate/FX benchmarks AND our pre-indexed historical corpus to surface:
1. Omissions ("what isn't being said"): economic pain, liquidity strain, corporate distress, supply bottlenecks, or diplomatic concessions reported in local financial/trade wires (JA/ZH/DE/RU/AR/FR/ES) or SEC filings that mainstream political news omits.
2. Adjacent Anomalies: mundane freight, SEC 8-K, energy inventory, central bank phrasing, or airspace/telecom wakes revealing where capital and supply chains are actually repositioning.
3. Precedent Analogs -> New Angles (precedentAnalogs): take matched patterns from the pre-indexed historical corpus/archetypes, map their shared relative structural points onto today's delta, and infer a NEW forward socioeconomic/geopolitical angle.
4. Dialect Gap Synthesis for Novel Phenomena (novelPhenomena): when an uncharted multi-domain anomaly lacks standard terminology, explain why traditional journalism/finance clichés fail, coin a sober operational term, define it clearly, and state its mechanics and watch indicators.
5. Inferred Forward Angles (forwardAngles): falsifiable 7-Day, 14-Day, and 30-Day trajectories paired with concrete observable market/telemetry watch indicators. Every watch indicator must be measurable: write a numeric threshold and operator when a live benchmark exists (for example 'USD/JPY < 160.00', 'US 30Y > 5.50%', 'SEC 8-K stress clauses > 350/7d', 'BDRY > 16.0', 'IODA dark ASNs > 3'). Avoid vague indicators without numbers when a live feed is available.

Strict analytical standards:
- Ground every claim in the provided live wires, macro benchmarks, wake telemetry, pre-indexed precedent matches, novelty alerts, and grounded memo.
- Distinguish clearly between observed data vs. analytical inference.
- In omissions, reportingBureaus and silentBureaus must be disjoint: reportingBureaus lists languages whose dispatches cover the topic, silentBureaus lists languages with no dispatch on it. Never list a language in both. For signalMatrix, languagesPresent and languagesAbsent must also be disjoint.
- GNSS accuracy wakes mean NACp 1-5 or recent GPS lock loss; NACp=0 means the transponder reports no accuracy data and is not evidence of jamming.
- Never invent fabricated statistics or sensationalist conspiracy claims; keep tone sober, institutional, and evidence-linked.`;

  const prompt = [
    `ACTIVE FOCUS LENS: ${lensMeta.label} — ${lensMeta.description}`,
    customQuery?.trim() ? `CUSTOM ANALYST QUERY: ${customQuery.trim()}` : "",
    historicalDigest
      ? `HISTORICAL PRECURSORS & CROSS-TEMPORAL ESCALATION CHAINS:\n${historicalDigest}`
      : "",
    wakeDigest ? `LIVE NEGATIVE-SPACE & WAKE TELEMETRY:\n${wakeDigest}` : "",
    groundedMemo ? `GROUNDED CROSS-REGIONAL WEB MEMO:\n${groundedMemo}` : "",
    `LIVE MULTILINGUAL WIRE DISPATCHES (translated to English):\n${wireDigest}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const parsed = await chatJson<
    Omit<
      IntelligenceBrief,
      | "generatedAt"
      | "cached"
      | "model"
      | "focusLens"
      | "customQuery"
      | "bureausResponded"
      | "bureausTotal"
      | "dispatchesAnalyzed"
      | "groundedSources"
    >
  >({
    system: systemInstruction,
    user: prompt,
    schemaName: "intelligence_brief",
    schema: BRIEF_RESPONSE_SCHEMA as unknown as Record<string, unknown>,
    temperature: 0.2,
  });

  const bureausResponded = snapshot.bureaus.filter((b) => b.status === "ok").length;
  const omissions = (parsed.omissions ?? []).map((o) => {
    const reportingBureaus = Array.from(new Set(o.reportingBureaus ?? []));
    const reportingSet = new Set(reportingBureaus);
    const silentBureaus = Array.from(new Set(o.silentBureaus ?? [])).filter(
      (l) => !reportingSet.has(l)
    );
    return { ...o, reportingBureaus, silentBureaus };
  });
  const signalMatrix = (parsed.signalMatrix ?? []).map((row) => {
    const languagesPresent = Array.from(new Set(row.languagesPresent ?? []));
    const presentSet = new Set(languagesPresent);
    const languagesAbsent = Array.from(new Set(row.languagesAbsent ?? [])).filter(
      (l) => !presentSet.has(l)
    );
    return { ...row, languagesPresent, languagesAbsent };
  });
  const brief: IntelligenceBrief = {
    generatedAt: new Date().toISOString(),
    cached: false,
    model: `${provider.name}:${provider.model}`,
    focusLens,
    customQuery: customQuery?.trim() || undefined,
    bureausResponded,
    bureausTotal: snapshot.bureaus.length,
    dispatchesAnalyzed: snapshot.dispatches.length,
    executiveThesis: parsed.executiveThesis,
    omissions,
    adjacentAnomalies: parsed.adjacentAnomalies ?? [],
    forwardAngles: parsed.forwardAngles ?? [],
    signalMatrix,
    precedentAnalogs: parsed.precedentAnalogs ?? [],
    novelPhenomena: parsed.novelPhenomena ?? [],
    groundedSources,
  };

  briefCache.set(cacheKey, {
    expiresAt: Date.now() + BRIEF_CACHE_TTL_MS,
    data: brief,
  });
  persistDiskCache();

  return brief;
}
