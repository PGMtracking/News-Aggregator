import fs from "fs";
import { DATA_DIR, dataPath } from "./config.ts";
import { getMultilingualWireSnapshot } from "./feeds.ts";
import { fetchHistoricalBackfill } from "./history.ts";
import {
  evaluateLiveAgainstPrecedents,
  extractDomainAxes,
  getCorpusStats,
  indexHistoricalCorpus,
} from "./precedents.ts";
import { inferCorridorFromText } from "./history.ts";
import { getNegativeSpaceSnapshot } from "./signals.ts";
import { decideLedgerStatus, evaluateWatchIndicators } from "./ledger.ts";
import type {
  AircraftMissionClass,
  BlipOffEvent,
  ConvergentAnomaly,
  HistoricalBackfillSnapshot,
  HistoricalCorpusStats,
  IntelligenceBrief,
  LanguageCode,
  LearnedDialectEntry,
  MacroEscalationChain,
  NegativeSpaceSnapshot,
  NovelAnomalySignal,
  OrbitWakeEvent,
  PersistentTimelineEvent,
  PrecedentAnalogMatch,
  PredictionLedgerEntry,
  SilenceSpike,
  TrackerStateSummary,
  WireSnapshot,
} from "./types.ts";

const STATE_PATH = dataPath("horus-state.json");

export const POLL_INTERVAL_MS = 4 * 60 * 1000;
const TRACK_HISTORY_WINDOW_MS = 90 * 60 * 1000;
const BLIP_OFF_MIN_AGE_MS = 3 * 60 * 1000;
const BLIP_OFF_MAX_AGE_MS = 45 * 60 * 1000;

interface TrackSample {
  ts: number;
  lat: number;
  lon: number;
  alt: number | null;
  gs: number | null;
  track: number | null;
}

interface StoredTrackState {
  hex: string;
  callsign: string;
  aircraftType: string;
  missionClass: AircraftMissionClass;
  theater: string;
  isLadd: boolean;
  lastSeenMs: number;
  samples: TrackSample[];
}

interface PersistedState {
  totalPollsRecorded: number;
  lastPollAt: string | null;
  tracksByHex: Record<string, StoredTrackState>;
  bureauHistory: Record<string, { sourceName: string; language: LanguageCode; counts: number[] }>;
  blipOffEvents: BlipOffEvent[];
  orbitEvents: OrbitWakeEvent[];
  silenceSpikes: SilenceSpike[];
  convergentAnomalies: ConvergentAnomaly[];
  eventTimeline: PersistentTimelineEvent[];
  macroChains: MacroEscalationChain[];
  historicalBackfill: HistoricalBackfillSnapshot | null;
  precedentMatches: PrecedentAnalogMatch[];
  noveltyAlerts: NovelAnomalySignal[];
  learnedDialects: LearnedDialectEntry[];
  predictionLedger: PredictionLedgerEntry[];
}

const DEFAULT_STATE: PersistedState = {
  totalPollsRecorded: 0,
  lastPollAt: null,
  tracksByHex: {},
  bureauHistory: {},
  blipOffEvents: [],
  orbitEvents: [],
  silenceSpikes: [],
  convergentAnomalies: [],
  eventTimeline: [],
  macroChains: [],
  historicalBackfill: null,
  precedentMatches: [],
  noveltyAlerts: [],
  learnedDialects: [],
  predictionLedger: [],
};

let state: PersistedState = loadPersistedState();
let daemonTimer: ReturnType<typeof setInterval> | null = null;
let pollInFlight = false;
let backfillInFlight = false;

function loadPersistedState(): PersistedState {
  try {
    if (!fs.existsSync(STATE_PATH)) return structuredClone(DEFAULT_STATE);
    const raw = fs.readFileSync(STATE_PATH, "utf-8");
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    return {
      ...structuredClone(DEFAULT_STATE),
      ...parsed,
      tracksByHex: parsed.tracksByHex ?? {},
      bureauHistory: parsed.bureauHistory ?? {},
      blipOffEvents: Array.isArray(parsed.blipOffEvents) ? parsed.blipOffEvents : [],
      orbitEvents: Array.isArray(parsed.orbitEvents) ? parsed.orbitEvents : [],
      silenceSpikes: Array.isArray(parsed.silenceSpikes) ? parsed.silenceSpikes : [],
      convergentAnomalies: Array.isArray(parsed.convergentAnomalies)
        ? parsed.convergentAnomalies
        : [],
      eventTimeline: Array.isArray(parsed.eventTimeline) ? parsed.eventTimeline : [],
      macroChains: Array.isArray(parsed.macroChains) ? parsed.macroChains : [],
      historicalBackfill: parsed.historicalBackfill ?? null,
      precedentMatches: Array.isArray(parsed.precedentMatches) ? parsed.precedentMatches : [],
      noveltyAlerts: Array.isArray(parsed.noveltyAlerts) ? parsed.noveltyAlerts : [],
      learnedDialects: Array.isArray(parsed.learnedDialects) ? parsed.learnedDialects : [],
      predictionLedger: Array.isArray(parsed.predictionLedger) ? parsed.predictionLedger : [],
    };
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

function savePersistedState() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${STATE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state), "utf-8");
    fs.renameSync(tmp, STATE_PATH);
  } catch (err) {
    console.warn("Failed to persist tracker state:", err instanceof Error ? err.message : err);
  }
}

function normalizeHeadingDelta(a: number, b: number): number {
  let diff = b - a;
  while (diff > 180) diff -= 360;
  while (diff < -180) diff += 360;
  return diff;
}

function median(nums: number[]): number {
  if (nums.length === 0) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function upsertTimelineEvent(input: {
  fingerprint: string;
  kind: PersistentTimelineEvent["kind"];
  corridor: string;
  title: string;
  detail: string;
  severity: PersistentTimelineEvent["severity"];
  timestampIso: string;
}) {
  const existing = state.eventTimeline.find((e) => e.fingerprint === input.fingerprint);
  if (existing) {
    if (input.timestampIso > existing.lastSeenAt) {
      existing.lastSeenAt = input.timestampIso;
    }
    existing.detail = input.detail;
    existing.occurrenceCount += 1;
    if (input.severity === "High") existing.severity = "High";
  } else {
    state.eventTimeline.unshift({
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      fingerprint: input.fingerprint,
      kind: input.kind,
      corridor: input.corridor,
      title: input.title,
      detail: input.detail,
      severity: input.severity,
      firstSeenAt: input.timestampIso,
      lastSeenAt: input.timestampIso,
      occurrenceCount: 1,
    });
  }
}

function buildMacroEscalationChains(): MacroEscalationChain[] {
  const corridors = [
    "MENA / Levant / Red Sea",
    "Europe / Baltic / Black Sea",
    "Indo-Pacific / WestPac",
    "Latin America / Caribbean",
    "Global Telecom Routing",
  ];

  const chains: MacroEscalationChain[] = [];

  for (const corridor of corridors) {
    const timelineMatches = state.eventTimeline.filter((e) => e.corridor === corridor);
    const historicalMatches = (state.historicalBackfill?.worldEvents ?? []).filter(
      (h) => h.corridor === corridor
    );

    if (timelineMatches.length === 0 && historicalMatches.length < 2) continue;

    const linked: Array<{ date: string; kind: string; summary: string }> = [];
    const domainsSet = new Set<string>();

    for (const h of historicalMatches.slice(0, 6)) {
      domainsSet.add("Historical Chronology");
      linked.push({
        date: h.date,
        kind: h.category,
        summary: h.summary,
      });
    }

    for (const t of timelineMatches.slice(0, 6)) {
      domainsSet.add(t.kind);
      linked.push({
        date: t.lastSeenAt.slice(0, 10),
        kind: `${t.kind} (×${t.occurrenceCount})`,
        summary: `${t.title} — ${t.detail}`,
      });
    }

    if (corridor === "Global Telecom Routing" && state.historicalBackfill) {
      for (const r of state.historicalBackfill.recurringBlackouts.slice(0, 3)) {
        domainsSet.add("7-Day IODA Recurrence");
        linked.push({
          date: r.lastSeen.slice(0, 10),
          kind: `Recurring Blackout (${r.hitCount} hits)`,
          summary: `${r.entityName}: up to -${r.maxDropPercent}% across ${r.datasources.join(", ")}`,
        });
      }
    }

    if (linked.length < 2) continue;

    const timestamps = linked
      .map((l) => Date.parse(l.date))
      .filter((n) => !Number.isNaN(n));
    const spanDays =
      timestamps.length >= 2
        ? Math.max(
            1,
            Math.round((Math.max(...timestamps) - Math.min(...timestamps)) / 86400000)
          )
        : 1;

    const hasHighLive = timelineMatches.some((t) => t.severity === "High");

    chains.push({
      id: `chain-${corridor.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      corridor,
      title: `${corridor} · Cross-Temporal Escalation Chain`,
      synthesis: `Links ${historicalMatches.length} historical precursor event(s) over ${spanDays} day(s) with ${timelineMatches.length} live/persistent anomaly signal(s) across ${Array.from(
        domainsSet
      ).join(", ")}.`,
      spanDays,
      domainsInvolved: Array.from(domainsSet),
      linkedEvents: linked.sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 8),
      severity: hasHighLive || domainsSet.size >= 3 ? "High" : "Moderate",
    });
  }

  return chains.sort((a, b) => b.domainsInvolved.length - a.domainsInvolved.length);
}

function detectConvergentAnomalies(
  wires: WireSnapshot,
  signals: NegativeSpaceSnapshot,
  blipOffs: BlipOffEvent[],
  orbits: OrbitWakeEvent[]
): ConvergentAnomaly[] {
  const results: ConvergentAnomaly[] = [];
  const nowIso = new Date().toISOString();

  const corridorKeywords: Array<{
    corridor: string;
    theaterMatch: string;
    keywords: RegExp;
  }> = [
    {
      corridor: "Europe / Baltic / Black Sea",
      theaterMatch: "Europe / Baltic / Black Sea",
      keywords:
        /ukraine|russia|crimea|baltic|nato|germany|romania|poland|sabotage|black sea|украин|росси|крым/i,
    },
    {
      corridor: "MENA / Levant / Red Sea",
      theaterMatch: "MENA / Levant / Red Sea",
      keywords:
        /iraq|israel|lebanon|unifil|red sea|houthi|iran|syria|gaza|suez|hormuz|لبنان|العراق|إسرائيل/i,
    },
    {
      corridor: "Indo-Pacific / WestPac",
      theaterMatch: "Indo-Pacific / WestPac",
      keywords:
        /japan|china|taiwan|boj|yen|submarine|south china|philippines|防衛|原潜|日銀|台海|日本/i,
    },
  ];

  for (const cfg of corridorKeywords) {
    const theaterInfo = signals.airspaceSummary.byTheater.find(
      (t) => t.theater === cfg.theaterMatch
    );
    const matchingWires = wires.dispatches.filter((d) =>
      cfg.keywords.test(`${d.title} ${d.summary}`)
    );
    const languagesPresent = Array.from(new Set(matchingWires.map((d) => d.language)));
    const enCount = matchingWires.filter((d) => d.language === "EN").length;
    const nonEnCount = matchingWires.filter((d) => d.language !== "EN").length;

    const theaterBlips = blipOffs.filter((b) => b.theater === cfg.theaterMatch);
    const theaterOrbits = orbits.filter((o) => o.theater === cfg.theaterMatch);

    const evidence: string[] = [];
    const domains: string[] = [];

    if (theaterInfo && (theaterInfo.tankers > 0 || theaterInfo.isr > 0 || theaterInfo.ladd > 5)) {
      domains.push("Airspace Wakes");
      evidence.push(
        `${theaterInfo.count} mil/LADD tracks in theater (${theaterInfo.tankers} tankers, ${theaterInfo.isr} ISR, ${theaterInfo.ladd} masked)`
      );
    }

    if (theaterBlips.length > 0) {
      domains.push("Mid-Air Blip-Offs");
      evidence.push(
        `${theaterBlips.length} high-altitude transponder disappearances (${theaterBlips
          .slice(0, 2)
          .map((b) => b.callsign)
          .join(", ")})`
      );
    }

    if (theaterOrbits.length > 0) {
      domains.push("Holding Orbits");
      evidence.push(
        `${theaterOrbits.length} sustained racetrack orbit(s) (${theaterOrbits
          .slice(0, 2)
          .map((o) => `${o.callsign} ${o.cumulativeTurnDeg}°`)
          .join(", ")})`
      );
    }

    if (nonEnCount > 0 && nonEnCount >= enCount) {
      domains.push("Cross-Lingual Asymmetry");
      evidence.push(
        `${nonEnCount} non-English dispatches across [${languagesPresent.join(
          ", "
        )}] vs ${enCount} English dispatches`
      );
    }

    if (domains.length >= 2) {
      results.push({
        id: `conv-${cfg.corridor.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
        title: `${cfg.corridor}: Multi-Domain Signal Convergence`,
        corridor: cfg.corridor,
        domains,
        evidence,
        severity: domains.length >= 3 || theaterBlips.length > 0 ? "High" : "Moderate",
        detectedAt: nowIso,
      });
    }
  }

  const darkBgp = signals.internetBlackouts.filter(
    (b) => b.ripeVerified?.visibilityStatus === "Zero / Dark"
  );
  if (darkBgp.length > 0) {
    results.push({
      id: "conv-ripe-dark-bgp",
      title: `RIPEstat Confirmed BGP Withdrawal (${darkBgp.length} ASN Dark)`,
      corridor: "Global Telecom Routing",
      domains: ["IODA Blackout", "RIPEstat BGP"],
      evidence: darkBgp
        .slice(0, 3)
        .map((b) => `${b.entityName}: -${b.dropPercent}% in IODA and 0 RIS prefixes visible`),
      severity: "High",
      detectedAt: nowIso,
    });
  }

  const stressedMacro = (signals.macroIndicators ?? []).filter((m) => m.stressLevel === "High");
  if (stressedMacro.length > 0) {
    const sectorDispatches = wires.dispatches.filter(
      (d) =>
        d.sector === "Markets" ||
        d.sector === "CentralBank" ||
        d.sector === "SupplyChain" ||
        d.sector === "Filings"
    );
    results.push({
      id: "conv-macro-capital-stress",
      title: `Socioeconomic Capital Stress (${stressedMacro.map((m) => m.symbol).join(", ")})`,
      corridor: "Global Markets & Supply Chains",
      domains: ["Macro Benchmarks (z-score)", "Capital & Filings Wires"],
      evidence: [
        ...stressedMacro.slice(0, 4).map((m) => `${m.label}: ${m.value} ${m.unit} (${m.detail})`),
        `${sectorDispatches.length} live business, central bank, supply-chain & SEC 8-K items active`,
      ],
      severity: stressedMacro.length >= 2 ? "High" : "Moderate",
      detectedAt: nowIso,
    });
  }

  const plumbingSignals = (signals.macroIndicators ?? []).filter(
    (m) => m.category === "Liquidity & Plumbing" && m.stressLevel !== "Info"
  );
  if (plumbingSignals.length > 0 || (signals.secCorporatePulse?.velocityDeltaPct ?? 0) >= 15) {
    const evidence: string[] = plumbingSignals.map(
      (p) => `${p.label}: ${p.value} ${p.unit} (${p.detail})`
    );
    if (signals.secCorporatePulse && signals.secCorporatePulse.velocityDeltaPct >= 10) {
      evidence.push(
        `SEC 8-K stress clause velocity ${signals.secCorporatePulse.velocityDeltaPct >= 0 ? "+" : ""}${signals.secCorporatePulse.velocityDeltaPct}% (${signals.secCorporatePulse.window7dCount} in 7d vs ${signals.secCorporatePulse.baselineWeeklyAvg}/wk avg)`
      );
    }
    if (evidence.length > 0) {
      results.push({
        id: "conv-liquidity-plumbing-sec",
        title: "Dollar Plumbing & Corporate Stress Filing Convergence",
        corridor: "North America / Sovereign Policy",
        domains: ["NY Fed SOFR/RRP & Auctions", "SEC 8-K EFTS"],
        evidence: evidence.slice(0, 4),
        severity: plumbingSignals.some((p) => p.stressLevel === "High") ? "High" : "Moderate",
        detectedAt: nowIso,
      });
    }
  }

  const ewJamming = signals.gpsJammingWakes ?? [];
  if (ewJamming.length >= 1) {
    const theaters = Array.from(new Set(ewJamming.map((j) => j.theater)));
    results.push({
      id: "conv-gnss-ew-jamming",
      title: `GNSS / GPS Electronic Warfare Interference (${ewJamming.length} Airborne Tracks Degraded)`,
      corridor: theaters[0] || "Cross-Theater Airspace",
      domains: ["ADS-B NACp <= 5 / GPS Lost", "Theater Telemetry"],
      evidence: ewJamming
        .slice(0, 4)
        .map(
          (j) =>
            `${j.callsign} (${j.aircraftType}) in ${j.theater} at (${j.lat.toFixed(2)}, ${j.lon.toFixed(2)}) · NACp=${j.nacP ?? "?"} NIC=${j.nic ?? "?"}`
        ),
      severity: ewJamming.length >= 2 || ewJamming.some((j) => j.severity === "High") ? "High" : "Moderate",
      detectedAt: nowIso,
    });
  }

  const cyberPulse = signals.cyberExploitPulse;
  const cyberWires = wires.dispatches.filter((d) => d.sector === "Cyber");
  if (
    cyberPulse &&
    (cyberPulse.ransomwareLinkedCount > 0 || cyberPulse.recent10dKevCount >= 5) &&
    (cyberPulse.secItem105Count30d > 0 || cyberWires.length > 0)
  ) {
    results.push({
      id: "conv-cyber-kev-breach",
      title: `Zero-Day Exploitation & Material Cyber Breach Convergence`,
      corridor: "Global Critical Infrastructure",
      domains: ["CISA KEV Catalog", "SEC 8-K Item 1.05 & Cyber Wires"],
      evidence: [
        `${cyberPulse.recent10dKevCount} CISA KEVs added in last 10d (${cyberPulse.ransomwareLinkedCount} ransomware-linked)`,
        `${cyberPulse.secItem105Count30d} SEC 8-K Item 1.05 material cybersecurity filings in 30d`,
        ...cyberPulse.topRecentCves
          .slice(0, 2)
          .map((c) => `${c.cveId}: ${c.vendor} ${c.product} (${c.dateAdded})`),
      ],
      severity: cyberPulse.ransomwareLinkedCount >= 2 || cyberPulse.secItem105Count30d >= 2 ? "High" : "Moderate",
      detectedAt: nowIso,
    });
  }

  return results;
}

export async function runTrackerPoll(forceFetch = true): Promise<TrackerStateSummary> {
  if (pollInFlight) return getTrackerSummary();
  pollInFlight = true;

  try {
    const [wires, signals] = await Promise.all([
      getMultilingualWireSnapshot(forceFetch),
      getNegativeSpaceSnapshot(forceFetch),
    ]);

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const activeHexes = new Set<string>();

    const adsbHealthy = signals.feeds.some(
      (f) => f.id === "adsb-mil" && f.status === "ok" && f.count > 0
    );

    for (const ac of signals.aircraftTracks) {
      activeHexes.add(ac.hex);
      const existing = state.tracksByHex[ac.hex];
      const sample: TrackSample = {
        ts: nowMs,
        lat: ac.lat,
        lon: ac.lon,
        alt: ac.altitudeFt,
        gs: ac.groundSpeedKt,
        track: ac.trackDeg,
      };

      if (existing) {
        existing.callsign = ac.callsign;
        existing.theater = ac.theater;
        existing.missionClass = ac.missionClass;
        existing.lastSeenMs = nowMs;
        existing.samples = [
          ...existing.samples.filter((s) => nowMs - s.ts <= TRACK_HISTORY_WINDOW_MS),
          sample,
        ].slice(-24);
      } else {
        state.tracksByHex[ac.hex] = {
          hex: ac.hex,
          callsign: ac.callsign,
          aircraftType: ac.aircraftType,
          missionClass: ac.missionClass,
          theater: ac.theater,
          isLadd: ac.isLadd,
          lastSeenMs: nowMs,
          samples: [sample],
        };
      }
    }

    const blipOffs: BlipOffEvent[] = [];
    const orbits: OrbitWakeEvent[] = [];

    for (const [hex, track] of Object.entries(state.tracksByHex)) {
      const ageMs = nowMs - track.lastSeenMs;
      if (ageMs > TRACK_HISTORY_WINDOW_MS) {
        delete state.tracksByHex[hex];
        continue;
      }

      const last = track.samples[track.samples.length - 1];
      if (!last) continue;

      if (
        adsbHealthy &&
        !activeHexes.has(hex) &&
        ageMs >= BLIP_OFF_MIN_AGE_MS &&
        ageMs <= BLIP_OFF_MAX_AGE_MS &&
        last.alt !== null &&
        last.alt >= 3000 &&
        (last.gs === null || last.gs >= 130)
      ) {
        const event: BlipOffEvent = {
          hex,
          callsign: track.callsign,
          aircraftType: track.aircraftType,
          missionClass: track.missionClass,
          theater: track.theater,
          lastLat: last.lat,
          lastLon: last.lon,
          lastAltitudeFt: last.alt,
          lastSpeedKt: last.gs,
          lastSeenAt: new Date(track.lastSeenMs).toISOString(),
          goneSinceMinutes: Math.round(ageMs / 60000),
        };
        blipOffs.push(event);
        upsertTimelineEvent({
          fingerprint: `blip-${hex}-${event.lastSeenAt.slice(0, 13)}`,
          kind: "BlipOff",
          corridor: event.theater,
          title: `${event.callsign} (${event.aircraftType}) Mid-Air Blip-Off`,
          detail: `Vanished at ${event.lastAltitudeFt.toLocaleString()} ft (${event.missionClass})`,
          severity: event.missionClass === "Other Military" ? "Moderate" : "High",
          timestampIso: nowIso,
        });
      }

      if (track.samples.length >= 4) {
        let cumulativeTurn = 0;
        for (let i = 1; i < track.samples.length; i++) {
          const prevT = track.samples[i - 1].track;
          const currT = track.samples[i].track;
          if (typeof prevT === "number" && typeof currT === "number") {
            cumulativeTurn += Math.abs(normalizeHeadingDelta(prevT, currT));
          }
        }
        const durationMin = Math.round(
          (track.samples[track.samples.length - 1].ts - track.samples[0].ts) / 60000
        );
        if (cumulativeTurn >= 300 && durationMin >= 8) {
          const orbit: OrbitWakeEvent = {
            hex,
            callsign: track.callsign,
            aircraftType: track.aircraftType,
            missionClass: track.missionClass,
            theater: track.theater,
            centerLat: last.lat,
            centerLon: last.lon,
            cumulativeTurnDeg: Math.round(cumulativeTurn),
            sampleCount: track.samples.length,
            durationMinutes: durationMin,
          };
          orbits.push(orbit);
          upsertTimelineEvent({
            fingerprint: `orbit-${hex}-${nowIso.slice(0, 13)}`,
            kind: "Orbit",
            corridor: orbit.theater,
            title: `${orbit.callsign} (${orbit.aircraftType}) Sustained Holding Orbit`,
            detail: `${orbit.cumulativeTurnDeg} deg turn over ${orbit.durationMinutes}m (${orbit.missionClass})`,
            severity:
              orbit.missionClass === "Tanker / Refueling" ||
              orbit.missionClass === "ISR / Recon / AWACS"
                ? "High"
                : "Moderate",
            timestampIso: nowIso,
          });
        }
      }
    }

    blipOffs.sort((a, b) => a.goneSinceMinutes - b.goneSinceMinutes);
    orbits.sort((a, b) => b.cumulativeTurnDeg - a.cumulativeTurnDeg);

    const silenceSpikes: SilenceSpike[] = [];
    for (const b of wires.bureaus) {
      if (b.status !== "ok") continue;
      const entry = state.bureauHistory[b.sourceId] ?? {
        sourceName: b.sourceName,
        language: b.language,
        counts: [],
      };

      if (entry.counts.length >= 3) {
        const med = median(entry.counts);
        if (med >= 3 && b.itemCount < med) {
          const dropPct = Math.round(((med - b.itemCount) / med) * 100);
          if (dropPct >= 50) {
            const spike: SilenceSpike = {
              bureauId: b.sourceId,
              sourceName: b.sourceName,
              language: b.language,
              currentCount: b.itemCount,
              baselineMedian: Math.round(med),
              dropPercent: dropPct,
              detectedAt: nowIso,
            };
            silenceSpikes.push(spike);
            upsertTimelineEvent({
              fingerprint: `silence-${b.sourceId}-${nowIso.slice(0, 13)}`,
              kind: "SilenceSpike",
              corridor: "Global / Cross-Regional",
              title: `${b.sourceName} (${b.language}) Velocity Drop -${dropPct}%`,
              detail: `${b.itemCount} items vs baseline median ${Math.round(med)}`,
              severity: "Moderate",
              timestampIso: nowIso,
            });
          }
        }
      }

      entry.counts = [...entry.counts, b.itemCount].slice(-36);
      state.bureauHistory[b.sourceId] = entry;
    }

    const convergent = detectConvergentAnomalies(wires, signals, blipOffs, orbits);
    for (const c of convergent) {
      upsertTimelineEvent({
        fingerprint: `${c.id}-${nowIso.slice(0, 13)}`,
        kind: c.id === "conv-ripe-dark-bgp" ? "BlackoutDark" : "Convergent",
        corridor: c.corridor,
        title: c.title,
        detail: c.evidence.join(" | "),
        severity: c.severity,
        timestampIso: nowIso,
      });
    }

    state.eventTimeline.sort((a, b) => (a.lastSeenAt < b.lastSeenAt ? 1 : -1));
    state.eventTimeline = state.eventTimeline.slice(0, 250);

    state.totalPollsRecorded += 1;
    state.lastPollAt = nowIso;
    state.blipOffEvents = blipOffs.slice(0, 25);
    state.orbitEvents = orbits.slice(0, 20);
    state.silenceSpikes = silenceSpikes;
    state.convergentAnomalies = convergent;
    state.macroChains = buildMacroEscalationChains();

    const evaluated = evaluateLiveAgainstPrecedents({
      wires,
      signals: { ...signals, tracker: getTrackerSummary() },
      convergent,
      chains: state.macroChains,
      learnedDialects: state.learnedDialects,
    });
    state.precedentMatches = evaluated.precedentMatches;
    state.noveltyAlerts = evaluated.noveltyAlerts;

    // Verify active predictions against live thresholds and translated wires on every poll.
    sweepLedgerWithData(wires, signals);

    savePersistedState();
    return getTrackerSummary();
  } finally {
    pollInFlight = false;
  }
}

export async function runHistoricalBackfill(daysBack = 10): Promise<{
  backfill: HistoricalBackfillSnapshot;
  tracker: TrackerStateSummary;
}> {
  if (backfillInFlight && state.historicalBackfill) {
    return { backfill: state.historicalBackfill, tracker: getTrackerSummary() };
  }
  backfillInFlight = true;
  try {
    const backfill = await fetchHistoricalBackfill(daysBack);
    state.historicalBackfill = backfill;

    // Seed top historical recurring outages into persistent timeline
    for (const r of backfill.recurringBlackouts.slice(0, 6)) {
      upsertTimelineEvent({
        fingerprint: `hist-ioda-${r.entityCode}`,
        kind: "BlackoutDark",
        corridor: "Global Telecom Routing",
        title: `7-Day Recurring Blackout: ${r.entityName}`,
        detail: `${r.hitCount} alerts over 7 days (peak -${r.maxDropPercent}%)`,
        severity: r.maxDropPercent >= 70 ? "High" : "Moderate",
        timestampIso: r.lastSeen,
      });
    }

    state.eventTimeline.sort((a, b) => (a.lastSeenAt < b.lastSeenAt ? 1 : -1));
    state.eventTimeline = state.eventTimeline.slice(0, 250);
    state.macroChains = buildMacroEscalationChains();
    savePersistedState();

    return { backfill, tracker: getTrackerSummary() };
  } finally {
    backfillInFlight = false;
  }
}

export async function runHistoricalCorpusIndex(daysBack = 180): Promise<{
  corpusStats: HistoricalCorpusStats;
  tracker: TrackerStateSummary;
}> {
  const corpusStats = await indexHistoricalCorpus(daysBack);
  try {
    const [wires, signals] = await Promise.all([
      getMultilingualWireSnapshot(false),
      getNegativeSpaceSnapshot(false),
    ]);
    const evaluated = evaluateLiveAgainstPrecedents({
      wires,
      signals: { ...signals, tracker: getTrackerSummary() },
      convergent: state.convergentAnomalies,
      chains: state.macroChains,
      learnedDialects: state.learnedDialects,
    });
    state.precedentMatches = evaluated.precedentMatches;
    state.noveltyAlerts = evaluated.noveltyAlerts;
    savePersistedState();
  } catch {
    // Corpus stats saved regardless of live snapshot availability
  }
  return { corpusStats, tracker: getTrackerSummary() };
}

export function getHistoricalBackfill(): HistoricalBackfillSnapshot | null {
  return state.historicalBackfill;
}

export function getEventTimeline(): PersistentTimelineEvent[] {
  return state.eventTimeline;
}

export function getMacroChains(): MacroEscalationChain[] {
  return state.macroChains;
}

export function getPrecedentMatches(): PrecedentAnalogMatch[] {
  return state.precedentMatches;
}

export function getNoveltyAlerts(): NovelAnomalySignal[] {
  return state.noveltyAlerts;
}

export function getLearnedDialects(): LearnedDialectEntry[] {
  return state.learnedDialects;
}

export function getTrackerSummary(): TrackerStateSummary {
  return {
    daemonActive: Boolean(daemonTimer),
    pollIntervalSeconds: Math.round(POLL_INTERVAL_MS / 1000),
    totalPollsRecorded: state.totalPollsRecorded,
    lastPollAt: state.lastPollAt,
    trackedHexCount: Object.keys(state.tracksByHex).length,
    blipOffEvents: state.blipOffEvents,
    orbitEvents: state.orbitEvents,
    silenceSpikes: state.silenceSpikes,
    convergentAnomalies: state.convergentAnomalies,
    eventTimelineCount: state.eventTimeline.length,
    macroChains: state.macroChains,
    historicalReady: Boolean(state.historicalBackfill),
    historicalFetchedAt: state.historicalBackfill?.fetchedAt ?? null,
    corpusStats: getCorpusStats(),
    precedentMatches: state.precedentMatches,
    noveltyAlerts: state.noveltyAlerts,
    learnedDialects: state.learnedDialects,
  };
}

export function recordBriefAnglesToLedger(brief: IntelligenceBrief): PredictionLedgerEntry[] {
  const existingTitles = new Set(state.predictionLedger.map((e) => e.trajectoryTitle));
  for (const angle of brief.forwardAngles) {
    if (existingTitles.has(angle.trajectoryTitle)) continue;
    state.predictionLedger.unshift({
      id: `pred-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: brief.generatedAt,
      horizon: angle.horizon,
      trajectoryTitle: angle.trajectoryTitle,
      inferredMechanism: angle.inferredMechanism,
      watchIndicators: angle.watchIndicators,
      confidence: angle.confidence,
      focusLens: brief.focusLens,
      customQuery: brief.customQuery,
      status: "Active",
      matchedSignals: [],
    });
  }
  state.predictionLedger = state.predictionLedger.slice(0, 40);

  // Learn any newly coined dialect concepts from the LLM's Novel Phenomena synthesis
  if (Array.isArray(brief.novelPhenomena)) {
    for (const np of brief.novelPhenomena) {
      const term = np.coinedOperationalTerm?.trim();
      if (!term) continue;
      const existing = state.learnedDialects.find(
        (d) => d.coinedTerm.toLowerCase() === term.toLowerCase()
      );
      const text = `${np.anomalyCluster} ${np.plainDefinition} ${np.structuralMechanics}`;
      const axes = extractDomainAxes(text);
      const corridor = inferCorridorFromText(text);
      if (existing) {
        existing.usageCount += 1;
        existing.plainDefinition = np.plainDefinition || existing.plainDefinition;
      } else {
        state.learnedDialects.unshift({
          id: `dial-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          coinedTerm: term,
          plainDefinition: np.plainDefinition,
          whyStandardDialectFails: np.whyStandardDialectFails,
          signatureAxes: axes.length > 0 ? axes : ["diplomatic_rupture"],
          corridor,
          coinedAt: brief.generatedAt,
          usageCount: 1,
        });
      }
    }
    state.learnedDialects = state.learnedDialects.slice(0, 50);
  }

  savePersistedState();
  return state.predictionLedger;
}

export function getPredictionLedger(): PredictionLedgerEntry[] {
  return state.predictionLedger;
}

export function updatePredictionStatus(
  id: string,
  status: PredictionLedgerEntry["status"]
): PredictionLedgerEntry[] {
  const item = state.predictionLedger.find((e) => e.id === id);
  if (item) {
    item.status = status;
    item.lastCheckedAt = new Date().toISOString();
    savePersistedState();
  }
  return state.predictionLedger;
}

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "that",
  "this",
  "into",
  "over",
  "under",
  "near",
  "after",
  "before",
  "amid",
  "official",
  "further",
  "scale",
  "changes",
  "reports",
  "signals",
  "watch",
]);

export async function sweepLedgerAgainstLiveWorld(): Promise<PredictionLedgerEntry[]> {
  const [wires, signals] = await Promise.all([
    getMultilingualWireSnapshot(false),
    getNegativeSpaceSnapshot(false),
  ]);
  const ledger = sweepLedgerWithData(wires, signals);
  savePersistedState();
  return ledger;
}

function sweepLedgerWithData(
  wires: WireSnapshot,
  signals: NegativeSpaceSnapshot
): PredictionLedgerEntry[] {
  const corpus: Array<{ label: string; text: string }> = [
    ...wires.dispatches.map((d) => ({
      label: `[${d.language} / ${d.sourceName}] ${d.titleEn?.trim() || d.title}`,
      text: `${d.titleEn?.trim() || d.title} ${d.summaryEn?.trim() || d.summary}`.toLowerCase(),
    })),
    ...signals.geophysicalWakes.map((g) => ({
      label: `[${g.domain}] ${g.title}`,
      text: `${g.title} ${g.detail}`.toLowerCase(),
    })),
    ...signals.internetBlackouts.slice(0, 15).map((b) => ({
      label: `[IODA] ${b.entityName} (-${b.dropPercent}%)`,
      text: `${b.entityName} ${b.datasource}`.toLowerCase(),
    })),
    ...(signals.macroIndicators ?? []).map((m) => ({
      label: `[Macro ${m.symbol}] ${m.value} ${m.unit} (${m.detail})`,
      text: `${m.symbol} ${m.label} ${m.category} ${m.detail}`.toLowerCase(),
    })),
    ...(signals.gpsJammingWakes ?? []).map((j) => ({
      label: `[EW Jamming] ${j.callsign} (${j.theater}) NACp=${j.nacP ?? "?"}`,
      text: `gnss gps jamming electronic warfare ${j.theater} ${j.callsign} ${j.aircraftType}`.toLowerCase(),
    })),
    ...(signals.maritimeChokepoints ?? []).map((mc) => ({
      label: `[Marine] ${mc.name} ${mc.seaState} (${mc.waveHeightM}m)`,
      text: `maritime chokepoint sea state wave delay ${mc.name} ${mc.corridor} ${mc.seaState}`.toLowerCase(),
    })),
    ...(signals.cyberExploitPulse?.topRecentCves ?? []).map((cv) => ({
      label: `[CISA KEV] ${cv.cveId} ${cv.vendor} ${cv.product}`,
      text: `cyber zero-day cisa kev ransomware breach ${cv.cveId} ${cv.vendor} ${cv.product}`.toLowerCase(),
    })),
  ];

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const macroCalibrationRules: Array<{ regex: RegExp; symbols: string[] }> = [
    { regex: /oil|crude|brent|hormuz|tanker|naphtha|energy/, symbols: ["BZ=F"] },
    { regex: /natgas|natural gas|henry hub|lng/, symbols: ["NG=F"] },
    { regex: /grain|wheat|food|agricultural|black sea/, symbols: ["ZW=F"] },
    { regex: /dry bulk|baltic dry|bdry|charter|bulk shipping/, symbols: ["BDRY"] },
    { regex: /copper|industrial|supply|freight|manufacturing/, symbols: ["HG=F"] },
    { regex: /gold|safe haven|bullion/, symbols: ["GC=F"] },
    { regex: /yield|treasury|bond|auction|deficit|debt|curve/, symbols: ["^TNX", "10Y-3M", "UST-AUC", "US-DEBT"] },
    { regex: /yen|jpy|boj|carry trade|japan/, symbols: ["JPY=X"] },
    { regex: /sofr|repo|liquidity|funding|rrp|dollar/, symbols: ["SOFR", "ON-RRP", "DX-Y.NYB"] },
    { regex: /vix|volatility|margin|deleverag/, symbols: ["^VIX"] },
    { regex: /8-k|filing|force majeure|credit facility|impairment|sec/, symbols: ["SEC-8K"] },
  ];

  for (const entry of state.predictionLedger) {
    const previousByIndicator = new Map(
      (entry.indicatorChecks ?? []).map((c) => [c.indicator, c])
    );
    const indicatorChecks = evaluateWatchIndicators(entry.watchIndicators, signals).map((c) => {
      const prevHitAt = previousByIndicator.get(c.indicator)?.firstHitAt;
      return {
        ...c,
        firstHitAt: c.met === true ? prevHitAt ?? nowIso : prevHitAt,
      };
    });
    const measurable = indicatorChecks.filter((c) => c.met !== null);
    const thresholdTotal = measurable.length;
    const thresholdMetCount = measurable.filter((c) => c.met === true).length;
    const hitChecks = indicatorChecks.filter((c) => c.firstHitAt);
    const thresholdEverHitCount = hitChecks.length;
    const firstThresholdHitAt = hitChecks
      .map((c) => c.firstHitAt as string)
      .sort()[0];

    const matches: string[] = [];
    for (const indicator of entry.watchIndicators) {
      const tokens = indicator
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((t) => t.length >= 4 && !STOPWORDS.has(t));

      if (tokens.length < 2) continue;

      for (const item of corpus) {
        let hits = 0;
        for (const tok of tokens) {
          if (item.text.includes(tok)) hits++;
        }
        if (hits >= Math.min(3, Math.max(2, Math.ceil(tokens.length * 0.4)))) {
          if (!matches.includes(item.label)) {
            matches.push(item.label);
          }
          if (matches.length >= 4) break;
        }
      }
      if (matches.length >= 4) break;
    }

    // Closed-loop empirical macro outcome calibration
    const entryText = `${entry.trajectoryTitle} ${entry.inferredMechanism} ${entry.watchIndicators.join(" ")}`.toLowerCase();
    const matchedReadings: string[] = [];
    let stressedBenchmarkHits = 0;

    for (const rule of macroCalibrationRules) {
      if (!rule.regex.test(entryText)) continue;
      for (const sym of rule.symbols) {
        const m = (signals.macroIndicators ?? []).find((x) => x.symbol === sym);
        if (!m) continue;
        const reading = `${m.symbol}: ${m.value}${m.unit ? ` ${m.unit}` : ""}${
          typeof m.zScore === "number" ? ` (z=${m.zScore >= 0 ? "+" : ""}${m.zScore}σ)` : ""
        } [${m.stressLevel}]`;
        if (!matchedReadings.includes(reading)) {
          matchedReadings.push(reading);
        }
        if (m.stressLevel === "High" || m.stressLevel === "Moderate") {
          stressedBenchmarkHits++;
        }
      }
    }

    const horizonDays = entry.horizon === "7-Day" ? 7 : entry.horizon === "14-Day" ? 14 : 30;
    const ageDays = Math.max(
      0,
      Math.round((nowMs - (Date.parse(entry.createdAt) || nowMs)) / 86400000)
    );

    const expired = ageDays >= horizonDays;
    entry.indicatorChecks = indicatorChecks;
    entry.thresholdMetCount = thresholdMetCount;
    entry.thresholdTotal = thresholdTotal;
    entry.thresholdEverHitCount = thresholdEverHitCount;
    entry.firstThresholdHitAt = firstThresholdHitAt;
    entry.ageDays = ageDays;
    entry.horizonDays = horizonDays;
    entry.expired = expired;

    const metLabels = indicatorChecks
      .filter((c) => c.met === true)
      .map((c) => `${c.symbol}: ${c.liveValue} ${c.operator} ${c.threshold}`);
    const textSummary =
      matchedReadings.length > 0
        ? `macro: ${matchedReadings.slice(0, 3).join(" · ")}`
        : `${matches.length} live wire/wake match${matches.length === 1 ? "" : "es"}`;

    const verdict = decideLedgerStatus({
      currentStatus: entry.status,
      expired,
      thresholdTotal,
      thresholdEverHit: thresholdEverHitCount,
      matchesCount: matches.length,
      stressedBenchmarkHits,
    });

    if (verdict.resolvedNow) {
      entry.status = verdict.status;
      entry.resolvedAt = nowIso;
      if (thresholdTotal > 0) {
        entry.outcomeNote =
          verdict.status === "Corroborated"
            ? `Resolved at day ${ageDays}/${horizonDays}: ${thresholdEverHitCount} of ${thresholdTotal} thresholds hit during window${
                firstThresholdHitAt ? ` (first hit ${firstThresholdHitAt.slice(0, 16)}Z)` : ""} — ${hitChecks
                  .slice(0, 3)
                  .map((c) => `${c.symbol} ${c.operator} ${c.threshold}`)
                  .join(" ; ")}`
            : `Resolved at day ${ageDays}/${horizonDays}: 0 of ${thresholdTotal} thresholds hit by deadline.`;
      } else {
        entry.outcomeNote =
          verdict.status === "Corroborated"
            ? `Resolved at day ${ageDays}/${horizonDays}: no numeric thresholds; ${matches.length} wire matches with stressed macro evidence.`
            : `Resolved at day ${ageDays}/${horizonDays}: no numeric thresholds and insufficient wire/macro evidence.`;
      }
    }

    const thresholdSummary =
      thresholdTotal > 0
        ? `Thresholds now ${thresholdMetCount}/${thresholdTotal} · hit during window ${thresholdEverHitCount}/${thresholdTotal}`
        : "No measurable threshold";
    entry.autoScoreSummary = verdict.resolvedNow && entry.outcomeNote
      ? entry.outcomeNote
      : `Tracking day ${ageDays}/${horizonDays} · ${thresholdSummary} · ${textSummary}${
          metLabels.length > 0 ? ` · Now hit: ${metLabels.slice(0, 3).join(" ; ")}` : ""
        }`;

    entry.matchedSignals = matches;
    entry.lastCheckedAt = nowIso;
  }

  return state.predictionLedger;
}

export function startBackgroundTrackerDaemon() {
  if (daemonTimer) return;
  setTimeout(() => {
    // Warm wires (and their English translations) immediately so the first page load is fast.
    runTrackerPoll(false).catch((err) =>
      console.warn("Initial tracker poll warning:", err instanceof Error ? err.message : err)
    );

    if (!state.historicalBackfill) {
      runHistoricalBackfill(10).catch((err) =>
        console.warn("Initial historical backfill warning:", err instanceof Error ? err.message : err)
      );
    }

    (async () => {
      try {
        if (getCorpusStats().totalEvents < 200) {
          await runHistoricalCorpusIndex(180);
        }
      } catch (err) {
        console.warn("Initial 180d corpus indexing warning:", err instanceof Error ? err.message : err);
      }
    })();
  }, 100);

  daemonTimer = setInterval(() => {
    runTrackerPoll(true).catch((err) =>
      console.warn("Scheduled tracker poll warning:", err instanceof Error ? err.message : err)
    );
  }, POLL_INTERVAL_MS);
}
