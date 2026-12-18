import { useMemo, useState } from "react";
import { ArrowUpRight, RefreshCw } from "lucide-react";
import type { AircraftMissionClass, LanguageCode, NegativeSpaceSnapshot } from "../types";

interface WakeTelemetryViewProps {
  signals: NegativeSpaceSnapshot | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onPollTracker: () => void;
  pollingTracker: boolean;
}

function projectLonLat(lon: number, lat: number): { x: number; y: number } {
  const x = ((lon + 180) / 360) * 900;
  const y = ((90 - lat) / 180) * 420;
  return { x, y };
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

export function WakeTelemetryView({
  signals,
  loading,
  error,
  onRefresh,
  onPollTracker,
  pollingTracker,
}: WakeTelemetryViewProps) {
  const [missionFilter, setMissionFilter] = useState<AircraftMissionClass | "ALL">("ALL");
  const [wikiLangFilter, setWikiLangFilter] = useState<LanguageCode | "ALL">("ALL");

  const filteredAircraft = useMemo(() => {
    if (!signals) return [];
    if (missionFilter === "ALL") return signals.aircraftTracks;
    return signals.aircraftTracks.filter((ac) => ac.missionClass === missionFilter);
  }, [missionFilter, signals]);

  const filteredWiki = useMemo(() => {
    if (!signals) return [];
    if (wikiLangFilter === "ALL") return signals.wikiPreTremors;
    return signals.wikiPreTremors.filter((w) => w.language === wikiLangFilter);
  }, [signals, wikiLangFilter]);

  if (loading && !signals) {
    return (
      <div className="p-8 border border-[#1E2736] rounded-lg bg-[#11161F] text-sm text-slate-400">
        Connecting to live ADS-B military/LADD, IODA, RIPEstat BGP, Wikimedia, SIGMET, USGS, NASA
        EONET, NOAA space weather, FRED, FAA and GDELT feeds...
      </div>
    );
  }

  if (error && !signals) {
    return (
      <div className="p-6 border border-rose-500/40 bg-rose-950/20 rounded-lg text-sm text-rose-200">
        {error}
      </div>
    );
  }

  if (!signals) return null;

  const tracker = signals.tracker;

  return (
    <div className="space-y-8 max-w-6xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#1E2736] pb-5">
        <div className="space-y-1">
          <p className="font-mono text-xs text-amber-400">
            Zero-AI-Quota Continuous Wakes · Updated {formatTime(signals.fetchedAt)}
            {tracker
              ? ` · Rolling Polls: ${tracker.totalPollsRecorded} (${tracker.trackedHexCount} airframes in ring buffer)`
              : ""}
          </p>
          <h1 className="text-2xl font-semibold text-slate-100">
            Negative-Space Wake Telemetry
          </h1>
          <p className="text-xs text-slate-400 max-w-3xl leading-relaxed">
            Continuous 4-minute rolling tracker recording mid-air transponder blip-offs, holding
            orbits, RIPEstat-verified telecom blackouts, and cross-lingual Wikimedia pre-tremors.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onPollTracker}
            disabled={pollingTracker}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-amber-300 bg-[#18202D] hover:bg-[#1F293A] border border-[#2D3B52] rounded-md transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${pollingTracker ? "animate-spin" : ""}`} />
            <span>{pollingTracker ? "Recording Sample..." : "Record Tracker Sample"}</span>
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-200 bg-[#141A24] hover:bg-[#1B2331] border border-[#253042] rounded-md transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh Sensors</span>
          </button>
        </div>
      </div>

      {/* 4-Column Quantitative Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 border border-[#1E2736] rounded-lg bg-[#11161F] space-y-1">
          <div className="text-xs text-slate-400">Military &amp; LADD Transponders</div>
          <div className="font-mono text-2xl font-semibold text-slate-100">
            {signals.airspaceSummary.totalMilitary + signals.airspaceSummary.totalLaddMasked}
          </div>
          <div className="font-mono text-[11px] text-slate-500">
            {signals.airspaceSummary.totalMilitary} mil · {signals.airspaceSummary.totalLaddMasked}{" "}
            masked
          </div>
        </div>

        <div className="p-4 border border-[#1E2736] rounded-lg bg-[#11161F] space-y-1">
          <div className="text-xs text-slate-400">Blip-Offs &amp; Holding Orbits</div>
          <div className="font-mono text-2xl font-semibold text-amber-300">
            {(tracker?.blipOffEvents.length ?? 0) + (tracker?.orbitEvents.length ?? 0)}
          </div>
          <div className="font-mono text-[11px] text-slate-500">
            {tracker?.blipOffEvents.length ?? 0} blip-offs · {tracker?.orbitEvents.length ?? 0}{" "}
            orbits
          </div>
        </div>

        <div className="p-4 border border-[#1E2736] rounded-lg bg-[#11161F] space-y-1">
          <div className="text-xs text-slate-400">Telecom Blackout Craters</div>
          <div className="font-mono text-2xl font-semibold text-rose-300">
            {signals.internetBlackouts.length}
          </div>
          <div className="font-mono text-[11px] text-slate-500">
            IODA &ge;10% drops · RIPE BGP checked
          </div>
        </div>

        <div className="p-4 border border-[#1E2736] rounded-lg bg-[#11161F] space-y-1">
          <div className="text-xs text-slate-400">Convergent Alerts</div>
          <div className="font-mono text-2xl font-semibold text-sky-300">
            {tracker?.convergentAnomalies.length ?? 0}
          </div>
          <div className="font-mono text-[11px] text-slate-500">
            Zero-LLM spatial/wire crossovers
          </div>
        </div>
      </div>

      {/* Socioeconomic & Capital-Flow Bellwethers */}
      {signals.macroIndicators && signals.macroIndicators.length > 0 && (
        <section className="border border-[#1E2736] rounded-lg bg-[#11161F] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#1E2736] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Socioeconomic, Liquidity Plumbing &amp; SEC 8-K Bellwethers
              </h2>
              <p className="text-xs text-slate-400">
                Live commodities, 20-day rolling z-scores, 10Y-3M curve spread, NY Fed SOFR/RRP,
                US Treasury auction coverage, and SEC 8-K stress velocity.
              </p>
            </div>
            <span className="font-mono tabular-nums text-[11px] text-slate-500">
              {signals.macroIndicators.filter((m) => m.stressLevel === "High").length} high-stress ·{" "}
              {signals.macroIndicators.length} live series
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-px bg-[#1E2736]">
            {signals.macroIndicators.map((m) => (
              <div key={m.symbol} className="p-3.5 bg-[#11161F] space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-slate-400">
                    {m.symbol} · {m.category}
                  </span>
                  <span
                    className={`font-mono tabular-nums text-[11px] ${
                      m.stressLevel === "High"
                        ? "text-rose-300"
                        : m.stressLevel === "Moderate"
                        ? "text-amber-300"
                        : "text-slate-500"
                    }`}
                  >
                    {typeof m.zScore === "number"
                      ? `z=${m.zScore >= 0 ? "+" : ""}${m.zScore}σ · ${m.stressLevel}`
                      : `${m.stressLevel} Stress`}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-medium text-slate-200">{m.label}</span>
                  <span className="font-mono tabular-nums text-sm font-semibold text-slate-100">
                    {m.value}
                    {m.unit ? (
                      <span className="text-xs font-normal text-slate-400"> {m.unit}</span>
                    ) : null}
                  </span>
                </div>
                <div className="font-mono text-[11px] text-slate-400 truncate">{m.detail}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 60-Day Lead-Lag Correlation & SEC 8-K Stress Pulse */}
      {((signals.macroLeadLag && signals.macroLeadLag.length > 0) ||
        signals.secCorporatePulse) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="border border-[#1E2736] rounded-lg bg-[#11161F] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#1E2736] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">
                60-Day Quantitative Lead-Lag Matrix (Zero-AI)
              </h2>
              <span className="font-mono text-[11px] text-slate-500">1–5d Pearson shifts</span>
            </div>
            {!signals.macroLeadLag || signals.macroLeadLag.length === 0 ? (
              <div className="p-4 text-xs text-slate-400">
                No statistically significant (|r| &ge; 0.24) cross-asset lead-lag pairs over the
                trailing 60 trading sessions.
              </div>
            ) : (
              <div className="divide-y divide-[#1E2736] text-xs">
                {signals.macroLeadLag.map((ll) => (
                  <div key={ll.id} className="px-4 py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                      <span className="text-amber-300">
                        {ll.leaderSymbol} &rarr; {ll.followerSymbol} (+{ll.lagDays}d lag)
                      </span>
                      <span
                        className={`tabular-nums ${
                          Math.abs(ll.pearsonR) >= 0.35 ? "text-emerald-300" : "text-slate-400"
                        }`}
                      >
                        r = {ll.pearsonR >= 0 ? `+${ll.pearsonR}` : ll.pearsonR} (n={ll.sampleDays})
                      </span>
                    </div>
                    <p className="text-slate-300 leading-relaxed">{ll.interpretation}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {signals.secCorporatePulse && (
            <section className="border border-[#1E2736] rounded-lg bg-[#11161F] overflow-hidden">
              <div className="px-4 py-3 border-b border-[#1E2736] flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">
                    SEC EDGAR 8-K Stress-Clause Velocity
                  </h2>
                  <p className="font-mono text-[11px] text-slate-400">
                    {signals.secCorporatePulse.queryTerms}
                  </p>
                </div>
                <span
                  className={`font-mono tabular-nums text-xs shrink-0 ${
                    signals.secCorporatePulse.velocityDeltaPct >= 15
                      ? "text-rose-300"
                      : "text-amber-300"
                  }`}
                >
                  {signals.secCorporatePulse.velocityDeltaPct >= 0 ? "+" : ""}
                  {signals.secCorporatePulse.velocityDeltaPct}% vs 23d avg
                </span>
              </div>
              <div className="divide-y divide-[#1E2736] text-xs">
                {signals.secCorporatePulse.topRecentFilings.map((f) => (
                  <div
                    key={f.adsh || `${f.entity}-${f.fileDate}`}
                    className="px-4 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-slate-200 font-medium truncate">{f.entity}</div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {f.form} · Items {f.items.length > 0 ? f.items.join(", ") : "Standard"}
                      </div>
                    </div>
                    <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                      {f.fileDate}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* 10-Year Empirical Forward Return Cones */}
      {signals.macroReturnCones && signals.macroReturnCones.length > 0 && (
        <section className="border border-[#1E2736] rounded-lg bg-[#11161F] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#1E2736] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                10-Year Empirical Forward Return Cones (Zero-AI Regime Conditional Odds)
              </h2>
              <p className="text-xs text-slate-400">
                Historical next-30-day forward return distributions conditioned on each benchmark&apos;s
                current volatility or price regime over the past 10 years.
              </p>
            </div>
            <span className="font-mono text-[11px] text-slate-500">
              {signals.macroReturnCones.length} conditioned series
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-px bg-[#1E2736]">
            {signals.macroReturnCones.map((c) => (
              <div key={c.id} className="p-3.5 bg-[#11161F] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-amber-300">
                    {c.symbol} · n={c.historicalSamples}
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-400">
                    {c.positiveRatePct}% positive
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-medium text-slate-200">{c.label}</span>
                  <span
                    className={`font-mono tabular-nums text-sm font-semibold ${
                      c.medianNext30dPct >= 0 ? "text-emerald-300" : "text-rose-300"
                    }`}
                  >
                    {c.medianNext30dPct >= 0 ? "+" : ""}
                    {c.medianNext30dPct}% med
                  </span>
                </div>
                <div className="font-mono tabular-nums text-[11px] text-slate-400">
                  {c.triggerCondition} · IQR {c.p25Next30dPct >= 0 ? "+" : ""}
                  {c.p25Next30dPct}% to {c.p75Next30dPct >= 0 ? "+" : ""}
                  {c.p75Next30dPct}%
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Maritime Chokepoint Sea-State Telemetry */}
      {signals.maritimeChokepoints && signals.maritimeChokepoints.length > 0 && (
        <section className="border border-[#1E2736] rounded-lg bg-[#11161F] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#1E2736] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Global Maritime Chokepoint Sea-State &amp; Vessel Delay Telemetry
              </h2>
              <p className="text-xs text-slate-400">
                Live Open-Meteo marine wave heights, wind-wave swell, and surface current velocities
                across 6 strategic freight corridors.
              </p>
            </div>
            <span className="font-mono text-[11px] text-slate-500">
              {
                signals.maritimeChokepoints.filter((m) => m.seaState === "Rough / Delay Risk")
                  .length
              }{" "}
              rough · {signals.maritimeChokepoints.length} straits
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-px bg-[#1E2736]">
            {signals.maritimeChokepoints.map((m) => (
              <div key={m.id} className="p-3.5 bg-[#11161F] space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-100 truncate">{m.name}</span>
                  <span
                    className={`font-mono text-[11px] shrink-0 ${
                      m.seaState === "Rough / Delay Risk"
                        ? "text-rose-300"
                        : m.seaState === "Moderate Swell"
                        ? "text-amber-300"
                        : "text-emerald-300"
                    }`}
                  >
                    {m.seaState}
                  </span>
                </div>
                <div className="font-mono tabular-nums text-xs text-slate-300">
                  Wave {m.waveHeightM}m · Wind-wave {m.windWaveM}m · {m.currentVelocityMs} m/s
                </div>
                <div className="font-mono text-[11px] text-slate-500 truncate">{m.corridor}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* GNSS EW Jamming Sensor + CISA KEV & SEC Item 1.05 Cyber Breaches */}
      {((signals.gpsJammingWakes && signals.gpsJammingWakes.length > 0) ||
        signals.cyberExploitPulse) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="border border-[#1E2736] rounded-lg bg-[#11161F] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#1E2736] flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  GNSS Accuracy-Degraded Tracks ({signals.gpsJammingWakes?.length ?? 0})
                </h2>
                <p className="text-xs text-slate-400">
                  Airborne transponders (&ge;1,500 ft) reporting NACp 1–5 or recent GPS lock loss. NACp=0
                  means no accuracy data (not jamming) and is not counted.
                </p>
              </div>
              <span className="font-mono text-[11px] text-rose-300">ADS-B EW Sensor</span>
            </div>
            {!signals.gpsJammingWakes || signals.gpsJammingWakes.length === 0 ? (
              <div className="p-4 text-xs text-slate-400">
                No airborne NACp 1–5 or GPS lock-loss wakes detected in the current military/LADD
                snapshot.
              </div>
            ) : (
              <div className="divide-y divide-[#1E2736] max-h-64 overflow-y-auto text-xs">
                {signals.gpsJammingWakes.slice(0, 15).map((j) => (
                  <div
                    key={`${j.hex}-${j.callsign}`}
                    className="px-4 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-slate-100">
                        {j.callsign} ({j.aircraftType}) · {j.severity}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400">
                        {j.theater} · ({j.lat.toFixed(2)}, {j.lon.toFixed(2)})
                      </div>
                    </div>
                    <span className="font-mono tabular-nums text-[11px] text-rose-300 shrink-0">
                      NACp {j.nacP ?? "?"} · NIC {j.nic ?? "?"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {signals.cyberExploitPulse && (
            <section className="border border-[#1E2736] rounded-lg bg-[#11161F] overflow-hidden">
              <div className="px-4 py-3 border-b border-[#1E2736] flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">
                    CISA KEV Zero-Days &amp; SEC Item 1.05 Cyber Breaches
                  </h2>
                  <p className="font-mono text-[11px] text-slate-400">
                    {signals.cyberExploitPulse.totalCatalogCount.toLocaleString()} catalog CVEs ·{" "}
                    {signals.cyberExploitPulse.ransomwareLinkedCount} ransomware-linked (10d)
                  </p>
                </div>
                <span className="font-mono tabular-nums text-xs text-amber-300 shrink-0">
                  {signals.cyberExploitPulse.recent10dKevCount} KEVs/10d ·{" "}
                  {signals.cyberExploitPulse.secItem105Count30d} Item 1.05
                </span>
              </div>
              <div className="divide-y divide-[#1E2736] max-h-64 overflow-y-auto text-xs">
                {signals.cyberExploitPulse.topRecentCves.map((c) => (
                  <div
                    key={c.cveId}
                    className="px-4 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-slate-200 truncate">
                        {c.cveId} · {c.vendor} {c.product}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        Ransomware campaign use: {c.ransomwareUse}
                      </div>
                    </div>
                    <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                      {c.dateAdded}
                    </span>
                  </div>
                ))}
                {signals.cyberExploitPulse.recentItem105Filings.map((f, idx) => (
                  <div
                    key={`${f.entity}-${idx}`}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 bg-[#0E131B]"
                  >
                    <div className="min-w-0">
                      <div className="text-amber-200 font-medium truncate">{f.entity}</div>
                      <div className="font-mono text-[11px] text-slate-500">
                        SEC Form 8-K · Item 1.05 Material Cybersecurity Incident
                      </div>
                    </div>
                    <span className="font-mono tabular-nums text-[11px] text-amber-300 shrink-0">
                      {f.fileDate}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Deterministic Multi-Domain Convergent Alerts */}
      {tracker && tracker.convergentAnomalies.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-100">
            Multi-Domain Convergence Alerts (Zero-LLM)
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {tracker.convergentAnomalies.map((alert) => (
              <div
                key={alert.id}
                className="p-4 border border-amber-500/30 rounded-lg bg-[#131822] space-y-2"
              >
                <div className="font-mono text-[11px] text-amber-400">
                  {alert.severity} · {alert.domains.join(" + ")}
                </div>
                <div className="text-sm font-semibold text-slate-100">{alert.title}</div>
                <ul className="space-y-1">
                  {alert.evidence.map((ev) => (
                    <li key={ev} className="text-xs text-slate-300">
                      - {ev}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Time-Series Blip-Offs & Racetrack Orbits */}
      {tracker && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="border border-[#1E2736] rounded-lg bg-[#11161F] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#1E2736] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">
                Mid-Air Transponder Blip-Offs ({tracker.blipOffEvents.length})
              </h2>
              <span className="font-mono text-[11px] text-slate-500">&ge;3,000 ft</span>
            </div>
            {tracker.blipOffEvents.length === 0 ? (
              <div className="p-4 text-xs text-slate-400 leading-relaxed">
                {tracker.totalPollsRecorded < 2
                  ? "Collecting baseline samples (1 poll recorded so far). Blip-offs populate automatically after 2+ rolling polls 3–4 minutes apart—click Record Tracker Sample or wait for the background daemon."
                  : "No military or LADD aircraft vanished mid-cruise between the last rolling polls."}
              </div>
            ) : (
              <div className="divide-y divide-[#1E2736] max-h-64 overflow-y-auto text-xs">
                {tracker.blipOffEvents.map((b) => (
                  <div
                    key={`${b.hex}-${b.lastSeenAt}`}
                    className="px-4 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-slate-100">
                        {b.callsign} ({b.aircraftType}) · {b.missionClass}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400">
                        {b.theater} · Last {b.lastAltitudeFt.toLocaleString()} ft ({b.lastLat.toFixed(2)},{" "}
                        {b.lastLon.toFixed(2)})
                      </div>
                    </div>
                    <span className="font-mono text-rose-300 shrink-0">
                      -{b.goneSinceMinutes}m ago
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="border border-[#1E2736] rounded-lg bg-[#11161F] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#1E2736] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">
                Sustained Holding / Tanker Orbits ({tracker.orbitEvents.length})
              </h2>
              <span className="font-mono text-[11px] text-slate-500">&ge;300&deg; turn</span>
            </div>
            {tracker.orbitEvents.length === 0 ? (
              <div className="p-4 text-xs text-slate-400 leading-relaxed">
                {tracker.totalPollsRecorded < 4
                  ? `Accumulating track heading deltas (${tracker.totalPollsRecorded}/4 minimum polls recorded). Holding orbits populate once aircraft complete cumulative turns over multiple polls.`
                  : "No sustained racetrack orbits (>=300 deg cumulative heading change) detected in the current 90-minute window."}
              </div>
            ) : (
              <div className="divide-y divide-[#1E2736] max-h-64 overflow-y-auto text-xs">
                {tracker.orbitEvents.map((o) => (
                  <div
                    key={`${o.hex}-orbit`}
                    className="px-4 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-slate-100">
                        {o.callsign} ({o.aircraftType}) · {o.missionClass}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400">
                        {o.theater} · {o.sampleCount} samples over {o.durationMinutes}m
                      </div>
                    </div>
                    <span className="font-mono text-amber-300 shrink-0">
                      {o.cumulativeTurnDeg}&deg; turn
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Live Equirectangular Wake Projection */}
      <section className="border border-[#1E2736] rounded-lg bg-[#11161F] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Live Global Coordinate Projection
            </h2>
            <p className="font-mono text-[11px] text-slate-400">
              Amber: Tanker / ISR / Airlift · Slate: Other Mil · Rose: LADD Masked · Red Ring: GNSS
              Accuracy Degraded · Emerald Square: Chokepoint · Sky: Seismic / SIGMET / Thermal
            </p>
          </div>
          <div className="font-mono text-[11px] text-slate-500">
            {signals.aircraftTracks.length} plotted tracks
          </div>
        </div>

        <div className="w-full overflow-hidden rounded border border-[#1A2230] bg-[#0A0D13]">
          <svg
            viewBox="0 0 900 420"
            className="w-full h-auto block"
            role="img"
            aria-label="Global negative-space telemetry coordinate projection"
          >
            {[-120, -60, 0, 60, 120].map((lon) => {
              const { x } = projectLonLat(lon, 0);
              return (
                <line
                  key={`lon-${lon}`}
                  x1={x}
                  y1={0}
                  x2={x}
                  y2={420}
                  stroke="#182130"
                  strokeWidth={1}
                />
              );
            })}
            {[-60, -30, 0, 30, 60].map((lat) => {
              const { y } = projectLonLat(0, lat);
              return (
                <line
                  key={`lat-${lat}`}
                  x1={0}
                  y1={y}
                  x2={900}
                  y2={y}
                  stroke="#182130"
                  strokeWidth={1}
                />
              );
            })}

            {signals.geophysicalWakes.map((g) => {
              if (typeof g.lat !== "number" || typeof g.lon !== "number") return null;
              const { x, y } = projectLonLat(g.lon, g.lat);
              return (
                <circle
                  key={g.id}
                  cx={x}
                  cy={y}
                  r={g.severity === "High" ? 4.5 : 3}
                  fill="#38BDF8"
                  fillOpacity={0.7}
                >
                  <title>{`[${g.domain}] ${g.title} — ${g.detail}`}</title>
                </circle>
              );
            })}

            {signals.aircraftTracks.map((ac) => {
              const { x, y } = projectLonLat(ac.lon, ac.lat);
              const isHighSignal =
                ac.missionClass === "Tanker / Refueling" ||
                ac.missionClass === "ISR / Recon / AWACS" ||
                ac.missionClass === "Heavy Airlift";
              const fill = ac.isLadd
                ? "#FB7185"
                : isHighSignal
                ? "#FBBF24"
                : "#94A3B8";
              return (
                <circle
                  key={`${ac.hex}-${ac.callsign}`}
                  cx={x}
                  cy={y}
                  r={isHighSignal ? 3.5 : 2.3}
                  fill={fill}
                  fillOpacity={0.88}
                >
                  <title>{`${ac.callsign} (${ac.aircraftType}) · ${ac.missionClass} · ${ac.theater} · Alt: ${
                    ac.altitudeFt ?? "N/A"
                  } ft`}</title>
                </circle>
              );
            })}

            {(signals.maritimeChokepoints ?? []).map((m) => {
              const { x, y } = projectLonLat(m.lon, m.lat);
              const stroke =
                m.seaState === "Rough / Delay Risk"
                  ? "#FB7185"
                  : m.seaState === "Moderate Swell"
                  ? "#FBBF24"
                  : "#34D399";
              return (
                <rect
                  key={m.id}
                  x={x - 3.5}
                  y={y - 3.5}
                  width={7}
                  height={7}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={1.6}
                >
                  <title>{`[Chokepoint] ${m.name} · ${m.seaState} · Wave ${m.waveHeightM}m`}</title>
                </rect>
              );
            })}

            {(signals.gpsJammingWakes ?? []).map((j) => {
              const { x, y } = projectLonLat(j.lon, j.lat);
              return (
                <circle
                  key={`ew-${j.hex}`}
                  cx={x}
                  cy={y}
                  r={6.5}
                  fill="none"
                  stroke="#F43F5E"
                  strokeWidth={1.5}
                >
                  <title>{`[GNSS accuracy degraded] ${j.callsign} (${j.aircraftType}) · ${j.theater} · NACp=${
                    j.nacP ?? "?"
                  } NIC=${j.nic ?? "?"}`}</title>
                </circle>
              );
            })}
          </svg>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 pt-1">
          {signals.feeds.map((f) => (
            <div key={f.id} className="px-2.5 py-2 rounded border border-[#1A2230] bg-[#0D1119]">
              <div className="text-[11px] font-medium text-slate-200 truncate">{f.name}</div>
              <div className="font-mono text-[11px] text-slate-500">
                {f.status === "ok" ? `${f.count} live` : f.error || "Error"}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Theater Breakdown + Internet Blackouts (with RIPE BGP Verification) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="border border-[#1E2736] rounded-lg bg-[#11161F] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#1E2736]">
            <h2 className="text-sm font-semibold text-slate-100">
              Airspace Density by Strategic Corridor
            </h2>
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#1E2736] text-slate-400">
                <th className="py-2.5 px-4">Theater</th>
                <th className="py-2.5 px-3 text-right font-mono">Total</th>
                <th className="py-2.5 px-3 text-right font-mono">Tankers</th>
                <th className="py-2.5 px-3 text-right font-mono">ISR</th>
                <th className="py-2.5 px-4 text-right font-mono">LADD</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2736]">
              {signals.airspaceSummary.byTheater.map((t) => (
                <tr key={t.theater} className="hover:bg-[#151C28]">
                  <td className="py-2.5 px-4 text-slate-200">{t.theater}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-slate-200">{t.count}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-amber-300">{t.tankers}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-amber-300">{t.isr}</td>
                  <td className="py-2.5 px-4 text-right font-mono text-rose-300">{t.ladd}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="border border-[#1E2736] rounded-lg bg-[#11161F] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#1E2736] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">
              Internet &amp; BGP Craters (IODA + RIPEstat)
            </h2>
            <span className="font-mono text-[11px] text-slate-500">Top drops</span>
          </div>
          <div className="max-h-72 overflow-y-auto divide-y divide-[#1E2736]">
            {signals.internetBlackouts.length === 0 ? (
              <div className="p-4 text-xs text-slate-500">
                No &ge;10% BGP/probing drops reported in the current 24h window.
              </div>
            ) : (
              signals.internetBlackouts.slice(0, 15).map((b) => (
                <div
                  key={`${b.entityCode}-${b.datasource}`}
                  className="px-4 py-2.5 flex items-center justify-between gap-4 text-xs"
                >
                  <div className="min-w-0">
                    <div className="text-slate-200 truncate">{b.entityName}</div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {b.entityType} · {b.datasource} · {b.currentValue}/{b.baselineValue}
                      {b.ripeVerified
                        ? ` · RIPE BGP: ${b.ripeVerified.visibilityStatus} (${b.ripeVerified.announcedPrefixesV4}p)`
                        : ""}
                    </div>
                  </div>
                  <div className="font-mono text-xs text-rose-300 shrink-0">
                    -{b.dropPercent}%
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Wikimedia 17-Language Collective Attention Pre-Tremors */}
      <section className="border border-[#1E2736] rounded-lg bg-[#11161F] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1E2736] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Cross-Lingual Wikipedia Attention Leads
            </h2>
            <p className="text-xs text-slate-400">
              Top viewed entries across tracked language editions. A view spike is a lead, not proof:
              the list mixes news-driven spikes with pop-culture pages.
            </p>
          </div>
          <select
            value={wikiLangFilter}
            onChange={(e) => setWikiLangFilter(e.target.value as LanguageCode | "ALL")}
            className="px-3 py-1.5 text-xs bg-[#0D1119] border border-[#232D3F] rounded-md text-slate-200 focus:outline-none focus:border-amber-400"
          >
            <option value="ALL">All 17 Languages</option>
            {(["AR", "RU", "ZH", "JA", "FR", "DE", "ES", "EN", "KO", "TR", "HI", "ID", "PT", "IT", "UK", "FA", "HE"] as LanguageCode[]).map((c) => (
              <option key={c} value={c}>
                {c} Wikipedia
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:gap-px bg-[#1E2736]">
          {filteredWiki.slice(0, 24).map((w) => (
            <a
              key={`${w.project}-${w.article}`}
              href={w.url}
              target="_blank"
              rel="noopener noreferrer"
              className="p-3 bg-[#11161F] hover:bg-[#151C28] flex items-start justify-between gap-2 transition-colors"
            >
              <div className="min-w-0 space-y-1">
                <div className="font-mono text-[11px] text-amber-300">
                  {w.language} · #{w.rank} · {w.views.toLocaleString()} views
                </div>
                <div className="text-xs text-slate-100 truncate">{w.article}</div>
              </div>
              <ArrowUpRight className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
            </a>
          ))}
        </div>
      </section>

      {/* Live Track Inspector */}
      <section className="border border-[#1E2736] rounded-lg bg-[#11161F] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1E2736] flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-100">
            Live Priority Airspace Wakes ({filteredAircraft.length})
          </h2>
          <select
            value={missionFilter}
            onChange={(e) => setMissionFilter(e.target.value as AircraftMissionClass | "ALL")}
            className="px-3 py-1.5 text-xs bg-[#0D1119] border border-[#232D3F] rounded-md text-slate-200 focus:outline-none focus:border-amber-400"
          >
            <option value="ALL">All Mission Classes</option>
            <option value="Tanker / Refueling">Tanker / Refueling</option>
            <option value="ISR / Recon / AWACS">ISR / Recon / AWACS</option>
            <option value="Heavy Airlift">Heavy Airlift</option>
            <option value="Executive / Command">Executive / Command</option>
            <option value="LADD Masked">LADD Privacy-Masked</option>
            <option value="Other Military">Other Military</option>
          </select>
        </div>

        <div className="overflow-x-auto max-h-96 overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#1E2736] text-slate-400 sticky top-0 bg-[#11161F]">
                <th className="py-2.5 px-4">Callsign</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3">Mission Wake</th>
                <th className="py-2.5 px-3">Theater</th>
                <th className="py-2.5 px-3 text-right font-mono">Alt (ft)</th>
                <th className="py-2.5 px-4 text-right font-mono">Speed (kt)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2736]">
              {filteredAircraft.slice(0, 60).map((ac) => (
                <tr key={`${ac.hex}-${ac.callsign}`} className="hover:bg-[#151C28]">
                  <td className="py-2.5 px-4 font-mono text-slate-100 whitespace-nowrap">
                    {ac.callsign}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-slate-400">{ac.aircraftType}</td>
                  <td className="py-2.5 px-3 text-amber-300 whitespace-nowrap">
                    {ac.missionClass}
                  </td>
                  <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">{ac.theater}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-slate-300">
                    {ac.altitudeFt !== null ? ac.altitudeFt.toLocaleString() : "GND"}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono text-slate-400">
                    {ac.groundSpeedKt !== null ? ac.groundSpeedKt : "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* GDELT Global Unrest & Conflict Events */}
      {signals.globalEvents && signals.globalEvents.length > 0 && (() => {
        const isFallback = signals.globalEvents.some(
          (ev) => ev.domain === "Google News fallback"
        );
        return (
          <section className="border border-[#1E2736] rounded-lg bg-[#11161F] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#1E2736]">
              <h2 className="text-sm font-semibold text-slate-100">
                {isFallback
                  ? "Global Unrest Headlines (Google News 24h fallback)"
                  : "GDELT Global Unrest & Conflict Events (last 24h, 65 languages)"}
              </h2>
              {isFallback && (
                <p className="text-xs text-slate-400">
                  GDELT is rate-limited from this network. These are live English Google News search
                  results, not GDELT event data.
                </p>
              )}
            </div>
            <div className="divide-y divide-[#1E2736]">
              {signals.globalEvents.map((ev) => (
                <div key={ev.id} className="px-4 py-3 flex items-start justify-between gap-4 text-xs">
                  <div className="space-y-1 min-w-0">
                    <div className="font-mono text-[11px] text-amber-300">
                      {ev.domain} · {ev.country}
                      {ev.language ? ` · ${ev.language.toUpperCase()}` : ""}
                    </div>
                    <a
                      href={ev.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-slate-100 hover:text-amber-300 font-medium"
                    >
                      {ev.title}
                    </a>
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 whitespace-nowrap shrink-0">
                    {formatTime(ev.seenAt)}
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })()}

      {/* Geophysical, SIGMET & Space Weather Log */}
      <section className="border border-[#1E2736] rounded-lg bg-[#11161F] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1E2736]">
          <h2 className="text-sm font-semibold text-slate-100">
            Geophysical, Aviation SIGMET &amp; RF Propagation Anomalies
          </h2>
        </div>
        <div className="divide-y divide-[#1E2736]">
          {signals.geophysicalWakes.map((g) => (
            <div key={g.id} className="px-4 py-3 flex items-start justify-between gap-4 text-xs">
              <div className="space-y-1 min-w-0">
                <div className="font-mono text-[11px] text-sky-300">
                  {g.domain} · Severity: {g.severity}
                </div>
                <div className="text-slate-100 font-medium">{g.title}</div>
                <div className="text-slate-400">{g.detail}</div>
              </div>
              <div className="font-mono text-[11px] text-slate-500 whitespace-nowrap shrink-0">
                {formatTime(g.timestamp)}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
