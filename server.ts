import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { buildZeroAiSignalMatrix } from "./server/asymmetry.ts";
import { getMultilingualWireSnapshot } from "./server/feeds.ts";
import { generateIntelligenceBrief, getLatestCachedBrief, getLlmStatus } from "./server/llm.ts";
import { getCorpusRecords, getCorpusStats } from "./server/precedents.ts";
import { getNegativeSpaceSnapshot } from "./server/signals.ts";
import {
  getEventTimeline,
  getHistoricalBackfill,
  getLearnedDialects,
  getMacroChains,
  getNoveltyAlerts,
  getPrecedentMatches,
  getPredictionLedger,
  getTrackerSummary,
  recordBriefAnglesToLedger,
  runHistoricalBackfill,
  runHistoricalCorpusIndex,
  runTrackerPoll,
  startBackgroundTrackerDaemon,
  sweepLedgerAgainstLiveWorld,
  updatePredictionStatus,
} from "./server/tracker.ts";
import type { FocusLens, LanguageCode, PredictionLedgerEntry } from "./server/types.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const VALID_LENSES = new Set<FocusLens>([
  "all",
  "geopolitics-logistics",
  "energy-maritime",
  "sovereign-finance",
  "tech-dual-use",
  "climate-infrastructure",
]);
const VALID_LANGS = new Set<LanguageCode>([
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
]);

function buildMarkdownDossier(params: {
  wires: Awaited<ReturnType<typeof getMultilingualWireSnapshot>>;
  signals: Awaited<ReturnType<typeof getNegativeSpaceSnapshot>>;
  tracker: ReturnType<typeof getTrackerSummary>;
  brief: ReturnType<typeof getLatestCachedBrief>;
  ledger: PredictionLedgerEntry[];
}): string {
  const { wires, signals, tracker, brief, ledger } = params;
  const backfill = getHistoricalBackfill();
  const lines: string[] = [
    `# Horus Lens — Longitudinal & Live World Intelligence Dossier`,
    `Generated: ${new Date().toISOString()}`,
    `Bureaus Online: ${wires.bureaus.filter((b) => b.status === "ok").length}/${wires.bureaus.length} | Dispatches: ${wires.dispatches.length}`,
    `Airspace Wakes: ${signals.airspaceSummary.totalMilitary} Military, ${signals.airspaceSummary.totalLaddMasked} LADD Masked | Tracker Polls: ${tracker.totalPollsRecorded}`,
    "",
  ];

  if (tracker.precedentMatches.length > 0) {
    lines.push("## 1A. Structural Precedent Analogs (Pre-Indexed Historical Corpus)");
    for (const pm of tracker.precedentMatches) {
      lines.push(
        `- **${pm.historicalTitle}** (${pm.similarityScore}% similarity | ${pm.historicalWindow})`
      );
      lines.push(`  - Relative points: ${pm.sharedRelativePoints.join(" ; ")}`);
      lines.push(`  - Delta today: ${pm.divergentDeltaToday}`);
      lines.push(`  - Projected angle seed: ${pm.projectedAngleSeed}`);
    }
    lines.push("");
  }

  if (tracker.noveltyAlerts.length > 0) {
    lines.push("## 1B. Uncharted Novel Anomalies (Dialect Gaps)");
    for (const na of tracker.noveltyAlerts) {
      lines.push(`- **${na.title}** (Novelty ${na.noveltyScore}% | ${na.corpusCoOccurrences} corpus hits)`);
      lines.push(`  - Gap reason: ${na.vocabularyGapReason}`);
      if (na.matchedLearnedDialect) {
        lines.push(`  - Learned dialect: ${na.matchedLearnedDialect.term} — ${na.matchedLearnedDialect.definition}`);
      }
    }
    lines.push("");
  }

  if (tracker.macroChains.length > 0) {
    lines.push("## 1. Cross-Temporal Macro Escalation Chains");
    for (const c of tracker.macroChains) {
      lines.push(`- **[${c.severity}] ${c.title}** — ${c.synthesis}`);
      for (const le of c.linkedEvents.slice(0, 5)) {
        lines.push(`  - ${le.date} [${le.kind}]: ${le.summary}`);
      }
    }
    lines.push("");
  }

  if (tracker.convergentAnomalies.length > 0) {
    lines.push("## 2. Deterministic Multi-Domain Convergence Alerts");
    for (const c of tracker.convergentAnomalies) {
      lines.push(`- **[${c.severity}] ${c.title}** (${c.domains.join(" + ")})`);
      for (const ev of c.evidence) lines.push(`  - ${ev}`);
    }
    lines.push("");
  }

  if (tracker.blipOffEvents.length > 0 || tracker.orbitEvents.length > 0) {
    lines.push("## 3. Time-Series Airspace Wakes (Blip-Offs & Holding Orbits)");
    for (const b of tracker.blipOffEvents) {
      lines.push(
        `- **Blip-Off:** ${b.callsign} (${b.aircraftType}, ${b.missionClass}) vanished in ${b.theater} at ${b.lastAltitudeFt}ft (${b.goneSinceMinutes}m ago)`
      );
    }
    for (const o of tracker.orbitEvents) {
      lines.push(
        `- **Orbit:** ${o.callsign} (${o.aircraftType}, ${o.missionClass}) circling in ${o.theater} (${o.cumulativeTurnDeg} deg turn over ${o.durationMinutes}m)`
      );
    }
    lines.push("");
  }

  if (brief) {
    lines.push("## 4. Latest Synthesized Cross-Lingual Brief");
    lines.push(`**Thesis:** ${brief.executiveThesis}`);
    lines.push("");
    for (const om of brief.omissions) {
      lines.push(`### Omission: ${om.topic} (${om.confidence})`);
      lines.push(`- Reporting: ${om.reportingBureaus.join(", ")} | Silent: ${om.silentBureaus.join(", ")}`);
      lines.push(`- Reported: ${om.whatIsReported}`);
      lines.push(`- Omitted: ${om.whatIsOmitted}`);
    }
    lines.push("");
  }

  if (backfill && backfill.worldEvents.length > 0) {
    lines.push(`## 5. Historical World Chronology (${backfill.daysCovered}-Day Sample)`);
    for (const h of backfill.worldEvents.slice(0, 20)) {
      lines.push(`- ${h.date} [${h.corridor}]: ${h.summary}`);
    }
    lines.push("");
  }

  if (signals.macroIndicators && signals.macroIndicators.length > 0) {
    lines.push("## 6. Socioeconomic, Liquidity Plumbing & SEC 8-K Bellwethers");
    for (const m of signals.macroIndicators) {
      const zTag = typeof m.zScore === "number" ? ` (z=${m.zScore >= 0 ? "+" : ""}${m.zScore}σ)` : "";
      lines.push(
        `- **${m.symbol}** (${m.label} · ${m.category}): ${m.value}${m.unit ? ` ${m.unit}` : ""}${zTag} | ${m.detail} | Stress: ${m.stressLevel}`
      );
    }
    if (signals.macroLeadLag && signals.macroLeadLag.length > 0) {
      lines.push("");
      lines.push("### 60-Day Lead-Lag Correlations");
      for (const ll of signals.macroLeadLag) {
        lines.push(`- ${ll.interpretation}`);
      }
    }
    if (signals.secCorporatePulse) {
      const sp = signals.secCorporatePulse;
      lines.push("");
      lines.push(
        `### SEC EDGAR 8-K Stress Pulse: ${sp.window7dCount} filings/7d (${sp.velocityDeltaPct >= 0 ? "+" : ""}${sp.velocityDeltaPct}% vs ${sp.baselineWeeklyAvg}/wk)`
      );
      for (const f of sp.topRecentFilings) {
        lines.push(`- ${f.fileDate} **${f.entity}** (${f.form} Items ${f.items.join(",") || "N/A"})`);
      }
    }
    if (signals.macroReturnCones && signals.macroReturnCones.length > 0) {
      lines.push("");
      lines.push("### 10-Year Empirical Forward Return Cones (Next 30 Days)");
      for (const c of signals.macroReturnCones) {
        lines.push(
          `- **${c.symbol} (${c.label})** | ${c.triggerCondition} (${c.historicalSamples} obs): Median ${
            c.medianNext30dPct >= 0 ? "+" : ""
          }${c.medianNext30dPct}% (IQR ${c.p25Next30dPct >= 0 ? "+" : ""}${c.p25Next30dPct}% to ${
            c.p75Next30dPct >= 0 ? "+" : ""
          }${c.p75Next30dPct}%, ${c.positiveRatePct}% positive)`
        );
      }
    }
    lines.push("");
  }

  if ((signals.gpsJammingWakes && signals.gpsJammingWakes.length > 0) || (signals.maritimeChokepoints && signals.maritimeChokepoints.length > 0) || signals.cyberExploitPulse) {
    lines.push("## 6B. Electronic Warfare, Chokepoint Sea-State & Cyber Exploits");
    if (signals.gpsJammingWakes && signals.gpsJammingWakes.length > 0) {
      lines.push(`### GNSS-Accuracy-Degraded Airborne Tracks (NACp 1–5 or GPS lock loss, ${signals.gpsJammingWakes.length} active)`);
      for (const j of signals.gpsJammingWakes.slice(0, 10)) {
        lines.push(
          `- **${j.callsign}** (${j.aircraftType}) in ${j.theater} at (${j.lat.toFixed(2)}, ${j.lon.toFixed(2)}) · NACp=${j.nacP ?? "?"} NIC=${j.nic ?? "?"} [${j.severity}]`
        );
      }
    }
    if (signals.maritimeChokepoints && signals.maritimeChokepoints.length > 0) {
      lines.push("### Maritime Chokepoint Sea-State (Open-Meteo Marine)");
      for (const m of signals.maritimeChokepoints) {
        lines.push(
          `- **${m.name}** (${m.corridor}): ${m.seaState} · Wave ${m.waveHeightM}m (wind-wave ${m.windWaveM}m) · Current ${m.currentVelocityMs} m/s`
        );
      }
    }
    if (signals.cyberExploitPulse) {
      const cy = signals.cyberExploitPulse;
      lines.push(
        `### CISA KEV Zero-Days & SEC Item 1.05 Cyber Breaches: ${cy.recent10dKevCount} KEVs/10d (${cy.ransomwareLinkedCount} ransomware-linked) · ${cy.secItem105Count30d} SEC Item 1.05 filings/30d`
      );
      for (const cv of cy.topRecentCves.slice(0, 5)) {
        lines.push(`- ${cv.dateAdded} **${cv.cveId}** (${cv.vendor} ${cv.product}) · Ransomware: ${cv.ransomwareUse}`);
      }
    }
    lines.push("");
  }

  if (signals.zeroAiSignalMatrix && signals.zeroAiSignalMatrix.length > 0) {
    lines.push("## 6C. Zero-AI 17-Bureau Cross-Lingual Asymmetry Matrix");
    for (const row of signals.zeroAiSignalMatrix) {
      lines.push(
        `- **[${row.asymmetryLevel}] ${row.narrative}** | Active: ${row.languagesPresent.join(",")} | Silent: ${
          row.languagesAbsent.join(",") || "None"
        } — ${row.framingDelta}`
      );
    }
    lines.push("");
  }

  lines.push("## 7. IODA + RIPEstat Telecom Craters");
  for (const b of signals.internetBlackouts.slice(0, 10)) {
    const ripe = b.ripeVerified
      ? ` | RIPE BGP: ${b.ripeVerified.visibilityStatus} (${b.ripeVerified.announcedPrefixesV4} prefixes)`
      : "";
    lines.push(`- ${b.entityName} [${b.datasource}]: -${b.dropPercent}%${ripe}`);
  }
  lines.push("");

  lines.push("## 8. Sector & Multilingual Wire Sample (English-normalized)");
  for (const d of wires.dispatches.slice(0, 40)) {
    const title = d.titleEn?.trim() || d.title;
    const original =
      d.language !== "EN" && d.titleEn && d.titleEn !== d.title
        ? ` _(original ${d.language}: ${d.title})_`
        : "";
    lines.push(`- [${d.language}/${d.sector}] **${d.sourceName}**: ${title}${original} (${d.link})`);
  }

  if (ledger.length > 0) {
    lines.push("");
    lines.push("## 9. Active Prediction Ledger");
    for (const p of ledger.slice(0, 12)) {
      lines.push(`- [${p.status} | ${p.horizon}] ${p.trajectoryTitle}`);
    }
  }

  return lines.join("\n");
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  // Simple in-memory rate limit for mutating API calls (per client IP).
  const RATE_WINDOW_MS = 60_000;
  const RATE_MAX_MUTATIONS = Math.max(5, Number(process.env.HORUS_RATE_LIMIT_POSTS) || 30);
  const mutationHits = new Map<string, number[]>();

  app.use("/api", (req, res, next) => {
    if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
      next();
      return;
    }

    const requiredToken = process.env.HORUS_API_TOKEN?.trim();
    if (requiredToken) {
      const headerToken =
        req.header("x-api-token") ||
        (req.header("authorization") || "").replace(/^Bearer\s+/i, "");
      if (headerToken !== requiredToken) {
        res.status(401).json({ error: "Unauthorized: missing or invalid API token." });
        return;
      }
    }

    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const now = Date.now();
    const recent = (mutationHits.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
    if (recent.length >= RATE_MAX_MUTATIONS) {
      res.status(429).json({ error: "Too many requests. Try again in a minute." });
      return;
    }
    recent.push(now);
    mutationHits.set(ip, recent);
    next();
  });

  let analyzeInFlight = false;
  let pollInFlight = false;
  let indexInFlight = false;
  let backfillInFlight = false;
  let sweepInFlight = false;

  const warmBrief = getLatestCachedBrief();
  if (warmBrief && getPredictionLedger().length === 0) {
    recordBriefAnglesToLedger(warmBrief);
  }

  startBackgroundTrackerDaemon();

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      llm: getLlmStatus(),
      hasCachedBrief: Boolean(getLatestCachedBrief()),
      tracker: getTrackerSummary(),
      timestamp: new Date().toISOString(),
    });
  });

  app.get("/api/wires", async (req, res) => {
    try {
      const force = req.query.refresh === "true";
      const snapshot = await getMultilingualWireSnapshot(force);
      res.json(snapshot);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load wire snapshot";
      res.status(500).json({ error: message });
    }
  });

  app.get("/api/signals", async (req, res) => {
    try {
      const force = req.query.refresh === "true";
      const [signals, wires] = await Promise.all([
        getNegativeSpaceSnapshot(force),
        getMultilingualWireSnapshot(false).catch(() => null),
      ]);
      res.json({
        ...signals,
        zeroAiSignalMatrix: wires ? buildZeroAiSignalMatrix(wires) : [],
        tracker: getTrackerSummary(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load wake telemetry";
      res.status(500).json({ error: message });
    }
  });

  app.post("/api/tracker/poll", async (_req, res) => {
    if (pollInFlight) {
      res.status(409).json({ error: "A tracker poll is already running." });
      return;
    }
    pollInFlight = true;
    try {
      const tracker = await runTrackerPoll(true);
      const [signals, wires] = await Promise.all([
        getNegativeSpaceSnapshot(false),
        getMultilingualWireSnapshot(false).catch(() => null),
      ]);
      res.json({
        ...signals,
        zeroAiSignalMatrix: wires ? buildZeroAiSignalMatrix(wires) : [],
        tracker,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Tracker poll failed";
      res.status(500).json({ error: message });
    } finally {
      pollInFlight = false;
    }
  });

  app.get("/api/timeline", (_req, res) => {
    res.json({
      timeline: getEventTimeline(),
      macroChains: getMacroChains(),
      backfill: getHistoricalBackfill(),
      corpusStats: getCorpusStats(),
      precedentMatches: getPrecedentMatches(),
      noveltyAlerts: getNoveltyAlerts(),
      learnedDialects: getLearnedDialects(),
      tracker: getTrackerSummary(),
    });
  });

  app.get("/api/corpus", (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
    const corridor = typeof req.query.corridor === "string" ? req.query.corridor : "ALL";
    const all = getCorpusRecords();
    const filtered = all
      .filter((r) => {
        if (corridor !== "ALL" && r.corridor !== corridor) return false;
        if (!q) return true;
        return r.summary.toLowerCase().includes(q) || r.category.toLowerCase().includes(q);
      })
      .slice(0, 80);

    res.json({
      corpusStats: getCorpusStats(),
      records: filtered,
      precedentMatches: getPrecedentMatches(),
      noveltyAlerts: getNoveltyAlerts(),
      learnedDialects: getLearnedDialects(),
    });
  });

  app.post("/api/corpus/index", async (req, res) => {
    if (indexInFlight) {
      res.status(409).json({ error: "Corpus indexing is already running." });
      return;
    }
    indexInFlight = true;
    try {
      const days = Math.min(365, Math.max(30, Number(req.body?.days) || 180));
      const { corpusStats, tracker } = await runHistoricalCorpusIndex(days);
      res.json({
        corpusStats,
        records: getCorpusRecords().slice(0, 80),
        precedentMatches: getPrecedentMatches(),
        noveltyAlerts: getNoveltyAlerts(),
        learnedDialects: getLearnedDialects(),
        tracker,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Corpus indexing failed";
      res.status(500).json({ error: message });
    } finally {
      indexInFlight = false;
    }
  });

  app.post("/api/history/backfill", async (req, res) => {
    if (backfillInFlight) {
      res.status(409).json({ error: "Historical backfill is already running." });
      return;
    }
    backfillInFlight = true;
    try {
      const days = Math.min(14, Math.max(3, Number(req.body?.days) || 10));
      const { backfill, tracker } = await runHistoricalBackfill(days);
      res.json({
        backfill,
        timeline: getEventTimeline(),
        macroChains: getMacroChains(),
        tracker,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Historical backfill failed";
      res.status(500).json({ error: message });
    } finally {
      backfillInFlight = false;
    }
  });

  app.get("/api/brief/cached", (_req, res) => {
    const brief = getLatestCachedBrief();
    res.json({ brief });
  });

  app.get("/api/ledger", (_req, res) => {
    res.json({ ledger: getPredictionLedger() });
  });

  app.post("/api/ledger/sweep", async (_req, res) => {
    if (sweepInFlight) {
      res.status(409).json({ error: "A ledger sweep is already running." });
      return;
    }
    sweepInFlight = true;
    try {
      const ledger = await sweepLedgerAgainstLiveWorld();
      res.json({ ledger });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Ledger sweep failed";
      res.status(500).json({ error: message });
    } finally {
      sweepInFlight = false;
    }
  });

  app.patch("/api/ledger/:id", (req, res) => {
    const { id } = req.params;
    const status = req.body?.status;
    if (status !== "Active" && status !== "Corroborated" && status !== "Invalidated") {
      res.status(400).json({ error: "Invalid status" });
      return;
    }
    const ledger = updatePredictionStatus(id, status);
    res.json({ ledger });
  });

  app.get("/api/dossier", async (_req, res) => {
    try {
      const [wires, signals] = await Promise.all([
        getMultilingualWireSnapshot(false),
        getNegativeSpaceSnapshot(false),
      ]);
      const tracker = getTrackerSummary();
      const brief = getLatestCachedBrief();
      const ledger = getPredictionLedger();
      const backfill = getHistoricalBackfill();
      const zeroAiSignalMatrix = buildZeroAiSignalMatrix(wires);
      const enrichedSignals = { ...signals, zeroAiSignalMatrix, tracker };
      const markdown = buildMarkdownDossier({
        wires,
        signals: enrichedSignals,
        tracker,
        brief,
        ledger,
      });
      res.json({
        generatedAt: new Date().toISOString(),
        markdown,
        jsonPayload: {
          generatedAt: new Date().toISOString(),
          tracker,
          signals: enrichedSignals,
          wires,
          backfill,
          corpusStats: getCorpusStats(),
          precedentMatches: getPrecedentMatches(),
          noveltyAlerts: getNoveltyAlerts(),
          learnedDialects: getLearnedDialects(),
          timeline: getEventTimeline(),
          macroChains: getMacroChains(),
          brief,
          ledger,
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Dossier export failed";
      res.status(500).json({ error: message });
    }
  });

  app.post("/api/analyze", async (req, res) => {
    if (analyzeInFlight) {
      res.status(409).json({ error: "An analysis is already running. Wait for it to finish." });
      return;
    }
    analyzeInFlight = true;
    try {
      const rawLens = String(req.body?.focusLens ?? "all") as FocusLens;
      const focusLens: FocusLens = VALID_LENSES.has(rawLens) ? rawLens : "all";
      const customQuery =
        typeof req.body?.customQuery === "string"
          ? req.body.customQuery.slice(0, 240)
          : undefined;
      const useLiveSearch = req.body?.useLiveSearch === true;
      const forceRefresh = req.body?.forceRefresh === true;

      const rawLangs = Array.isArray(req.body?.activeLanguages)
        ? (req.body.activeLanguages as unknown[]).filter(
            (l): l is LanguageCode => typeof l === "string" && VALID_LANGS.has(l as LanguageCode)
          )
        : undefined;

      const [snapshot, rawSignals] = await Promise.all([
        getMultilingualWireSnapshot(forceRefresh),
        getNegativeSpaceSnapshot(forceRefresh),
      ]);

      const signalsSnapshot = {
        ...rawSignals,
        zeroAiSignalMatrix: buildZeroAiSignalMatrix(snapshot),
        tracker: getTrackerSummary(),
      };

      if (snapshot.dispatches.length === 0) {
        res.status(502).json({
          error: "No live multilingual wire dispatches could be reached right now.",
        });
        return;
      }

      const brief = await generateIntelligenceBrief({
        snapshot,
        signalsSnapshot,
        historicalBackfill: getHistoricalBackfill(),
        focusLens,
        customQuery,
        useLiveSearch,
        activeLanguages: rawLangs,
        forceRefresh,
      });

      const ledger = recordBriefAnglesToLedger(brief);

      res.json({ brief, snapshot, signals: signalsSnapshot, ledger });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Analysis failed";
      const status =
        message.includes("429") || message.includes("RESOURCE_EXHAUSTED") || message.includes("rate limit")
          ? 429
          : message.includes("403") || message.includes("PERMISSION_DENIED")
          ? 403
          : 500;
      res.status(status).json({ error: message });
    } finally {
      analyzeInFlight = false;
    }
  });

  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*path}", (_req, res) => {
      const indexHtml = path.join(distDir, "index.html");
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send("Build artifacts not found. Run npm run build first.");
      }
    });
  }

  const HOST = process.env.HOST?.trim() || "127.0.0.1";
  app.listen(PORT, HOST, () => {
    console.log(`Horus Lens listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Server failed to start:", err);
  process.exit(1);
});
