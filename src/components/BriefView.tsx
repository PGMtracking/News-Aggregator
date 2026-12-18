import { ArrowUpRight, Bookmark, ExternalLink } from "lucide-react";
import {
  FOCUS_LENS_OPTIONS,
  type HistoricalCorpusStats,
  type IntelligenceBrief,
  type MacroEscalationChain,
  type NegativeSpaceSnapshot,
  type NovelAnomalySignal,
  type PrecedentAnalogMatch,
  type PredictionLedgerEntry,
  type WireSnapshot,
} from "../types";
import { formatTimestamp } from "../format";

interface BriefViewProps {
  analyzing: boolean;
  brief: IntelligenceBrief | null;
  wireSnapshot: WireSnapshot | null;
  signalsSnapshot: NegativeSpaceSnapshot | null;
  selectedLanguageCount: number;
  wiresLoading: boolean;
  activeBureauStats: { ok: number; total: number };
  corpusStats: HistoricalCorpusStats | null;
  copiedDossier: boolean;
  ledger: PredictionLedgerEntry[];
  precedentMatches: PrecedentAnalogMatch[];
  noveltyAlerts: NovelAnomalySignal[];
  macroChains: MacroEscalationChain[];
  onRunAnomalyScan: (forceRefresh?: boolean) => void;
  onNavigate: (tab: "brief" | "wakes" | "matrix" | "wires" | "ledger") => void;
  onExportDossier: (mode: "copy-md" | "download-json") => void;
  onSaveBrief: () => void;
}

export function BriefView({
  analyzing,
  brief,
  wireSnapshot,
  signalsSnapshot,
  selectedLanguageCount,
  wiresLoading,
  activeBureauStats,
  corpusStats,
  copiedDossier,
  ledger,
  precedentMatches,
  noveltyAlerts,
  macroChains,
  onRunAnomalyScan,
  onNavigate,
  onExportDossier,
  onSaveBrief,
}: BriefViewProps) {
  return (
    <>
    {analyzing && (
      <div className="space-y-4">
        <div className="p-6 border border-[#1E2736] rounded-lg bg-[#11161F] space-y-3">
          <div className="font-mono text-xs text-amber-400">
            Cross-examining {wireSnapshot?.dispatches.length ?? 0} dispatches and{" "}
            {signalsSnapshot
              ? signalsSnapshot.airspaceSummary.totalMilitary +
                signalsSnapshot.airspaceSummary.totalLaddMasked
              : 0}{" "}
            live airspace/blackout wakes across {selectedLanguageCount} language bureaus
          </div>
          <div className="h-5 w-2/3 bg-[#1A2230] rounded" />
          <div className="h-4 w-full bg-[#161D29] rounded" />
          <div className="h-4 w-5/6 bg-[#161D29] rounded" />
        </div>
      </div>
    )}

    {!analyzing && !brief && (
      <div className="space-y-8 max-w-5xl">
        <div className="p-7 border border-[#1E2736] rounded-lg bg-[#11161F] space-y-4">
          <div className="font-mono text-xs text-amber-400">
            Live Sensors Active · {wireSnapshot?.dispatches.length ?? 0} Dispatches (
            {activeBureauStats.ok}/{activeBureauStats.total} Bureaus) ·{" "}
            {signalsSnapshot
              ? `${
                  signalsSnapshot.airspaceSummary.totalMilitary +
                  signalsSnapshot.airspaceSummary.totalLaddMasked
                } Mil/LADD Aircraft · ${
                  signalsSnapshot.tracker?.totalPollsRecorded ?? 0
                } Rolling Polls`
              : "Loading Wake Sensors..."}
          </div>
          <h1 className="text-2xl font-semibold text-slate-100">
            Live World Signal Ready — Click Run Anomaly Scan for AI Synthesis
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed max-w-3xl">
            All {activeBureauStats.total || 37} multilingual, corporate &amp; sector wires
            (SEC 8-K Filings, Central Banks, Markets, Supply Chain, Energy, Maritime,
            Cyber) and live negative-space, EW jamming, chokepoint sea-state, CISA cyber,
            &amp; macro capital-flow sensors are streaming at zero LLM quota cost.
            Trigger <span className="text-amber-300 font-medium">Run Anomaly Scan</span>{" "}
            to synthesize omissions and log new forward trajectories into the Watch Ledger.
          </p>
          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onRunAnomalyScan(false)}
              disabled={wiresLoading}
              className="px-4 py-2 text-xs font-semibold text-[#0B0E14] bg-amber-400 hover:bg-amber-300 rounded-md transition-colors disabled:opacity-50"
            >
              Run Anomaly Scan
            </button>
            <button
              type="button"
              onClick={() => onNavigate("wakes")}
              className="px-4 py-2 text-xs font-medium text-slate-200 border border-[#2A374C] hover:bg-[#171E2B] rounded-md transition-colors"
            >
              Open Live Wake Telemetry
            </button>
            <button
              type="button"
              onClick={() => onNavigate("ledger")}
              className="px-4 py-2 text-xs font-medium text-slate-200 border border-[#2A374C] hover:bg-[#171E2B] rounded-md transition-colors"
            >
              Precedents &amp; Corpus ({corpusStats?.totalEvents ?? signalsSnapshot?.tracker?.corpusStats?.totalEvents ?? 0})
            </button>
            <button
              type="button"
              onClick={() => onExportDossier("copy-md")}
              className="px-4 py-2 text-xs font-medium text-slate-300 border border-[#253042] hover:bg-[#171E2B] rounded-md transition-colors"
            >
              {copiedDossier ? "Dossier Copied!" : "Copy World Dossier (MD)"}
            </button>
          </div>
        </div>

        {/* Socioeconomic & Capital-Flow Macro Strip (Zero-AI) */}
        {signalsSnapshot?.macroIndicators && signalsSnapshot.macroIndicators.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">
                Socioeconomic &amp; Capital-Flow Bellwethers (Zero-AI)
              </h2>
              <button
                type="button"
                onClick={() => onNavigate("wakes")}
                className="text-xs text-amber-400 hover:text-amber-300"
              >
                Open Full Macro Matrix
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {signalsSnapshot.macroIndicators.slice(0, 12).map((m) => (
                <div
                  key={m.symbol}
                  className="p-3.5 border border-[#1E2736] rounded-lg bg-[#11161F] space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-slate-400">
                      {m.symbol}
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
                        : m.stressLevel}
                    </span>
                  </div>
                  <div className="font-mono tabular-nums text-base font-semibold text-slate-100">
                    {m.value}
                    {m.unit ? (
                      <span className="text-xs font-normal text-slate-400"> {m.unit}</span>
                    ) : null}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">{m.label}</div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Precedents & Novel Dialect Gaps Strip (Zero-AI) */}
        {((precedentMatches.length > 0 ||
          (signalsSnapshot?.tracker?.precedentMatches?.length ?? 0) > 0) ||
          (noveltyAlerts.length > 0 ||
            (signalsSnapshot?.tracker?.noveltyAlerts?.length ?? 0) > 0)) && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">
                Matched Historical Precedents &amp; Novel Dialect Gaps (Zero-AI Corpus)
              </h2>
              <button
                type="button"
                onClick={() => onNavigate("ledger")}
                className="text-xs text-amber-400 hover:text-amber-300"
              >
                Inspect Corpus &amp; Glossary
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(precedentMatches.length > 0
                ? precedentMatches
                : signalsSnapshot?.tracker?.precedentMatches ?? []
              )
                .slice(0, 2)
                .map((pm) => (
                  <div
                    key={pm.id}
                    className="p-4 border border-[#263347] rounded-lg bg-[#11161F] space-y-2"
                  >
                    <div className="font-mono text-[11px] text-emerald-400">
                      {pm.similarityScore}% Precedent Match · {pm.historicalWindow}
                    </div>
                    <div className="text-sm font-semibold text-slate-100">
                      {pm.historicalTitle}
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      <span className="text-sky-300 font-medium">Angle seed: </span>
                      {pm.projectedAngleSeed}
                    </p>
                  </div>
                ))}
              {(noveltyAlerts.length > 0
                ? noveltyAlerts
                : signalsSnapshot?.tracker?.noveltyAlerts ?? []
              )
                .slice(0, 2)
                .map((na) => (
                  <div
                    key={na.id}
                    className="p-4 border border-amber-500/35 rounded-lg bg-[#131822] space-y-2"
                  >
                    <div className="font-mono text-[11px] text-amber-400">
                      Novelty {na.noveltyScore}% · Dialect Gap · {na.corpusCoOccurrences}{" "}
                      corpus hits
                    </div>
                    <div className="text-sm font-semibold text-slate-100">{na.title}</div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {na.matchedLearnedDialect
                        ? `Learned term "${na.matchedLearnedDialect.term}": ${na.matchedLearnedDialect.definition}`
                        : na.vocabularyGapReason}
                    </p>
                  </div>
                ))}
            </div>
          </section>
        )}

        {/* Cross-Temporal Macro Escalation Chains (Zero-AI) */}
        {(macroChains.length > 0 ||
          (signalsSnapshot?.tracker?.macroChains?.length ?? 0) > 0) && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">
                Cross-Temporal Macro Escalation Chains (Historical + Live Wakes)
              </h2>
              <button
                type="button"
                onClick={() => onNavigate("ledger")}
                className="text-xs text-amber-400 hover:text-amber-300"
              >
                Open Timeline &amp; Archive
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(macroChains.length > 0
                ? macroChains
                : signalsSnapshot?.tracker?.macroChains ?? []
              ).map((chain) => (
                <div
                  key={chain.id}
                  className="p-4 border border-[#273348] rounded-lg bg-[#11161F] space-y-2"
                >
                  <div className="font-mono text-[11px] text-amber-400">
                    {chain.severity} · {chain.corridor} · {chain.spanDays}d window
                  </div>
                  <div className="text-sm font-semibold text-slate-100">
                    {chain.title}
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {chain.synthesis}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Deterministic Zero-LLM Convergence Strip */}
        {signalsSnapshot?.tracker &&
          signalsSnapshot.tracker.convergentAnomalies.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-100">
                  Deterministic Multi-Domain Convergence (Zero-AI)
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate("wakes")}
                  className="text-xs text-amber-400 hover:text-amber-300"
                >
                  Full Wake Telemetry
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {signalsSnapshot.tracker.convergentAnomalies.map((c) => (
                  <div
                    key={c.id}
                    className="p-4 border border-amber-500/30 rounded-lg bg-[#131822] space-y-2"
                  >
                    <div className="font-mono text-[11px] text-amber-400">
                      {c.severity} · {c.domains.join(" + ")}
                    </div>
                    <div className="text-sm font-semibold text-slate-100">{c.title}</div>
                    <ul className="space-y-1">
                      {c.evidence.map((ev) => (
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

        {/* Live Snapshot Strip */}
        {signalsSnapshot && (
          <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="p-5 border border-[#1E2736] rounded-lg bg-[#11161F] space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-100">
                  Live Airspace Wakes (adsb.lol)
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate("wakes")}
                  className="text-xs text-amber-400 hover:text-amber-300"
                >
                  Map &amp; tracks
                </button>
              </div>
              <div className="divide-y divide-[#1E2736] text-xs">
                {signalsSnapshot.airspaceSummary.byTheater.slice(0, 5).map((t) => (
                  <div
                    key={t.theater}
                    className="py-2 flex items-center justify-between gap-3"
                  >
                    <span className="text-slate-200 truncate">{t.theater}</span>
                    <span className="font-mono text-[11px] text-slate-400 shrink-0">
                      {t.count} total · {t.tankers} tankers · {t.isr} ISR · {t.ladd} LADD
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-5 border border-[#1E2736] rounded-lg bg-[#11161F] space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-100">
                  Live Telecom Drops (IODA + RIPEstat)
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate("wakes")}
                  className="text-xs text-amber-400 hover:text-amber-300"
                >
                  All blackouts
                </button>
              </div>
              <div className="divide-y divide-[#1E2736] text-xs">
                {signalsSnapshot.internetBlackouts.slice(0, 5).map((b) => (
                  <div
                    key={`${b.entityCode}-${b.datasource}`}
                    className="py-2 flex items-center justify-between gap-3"
                  >
                    <span className="text-slate-200 truncate">{b.entityName}</span>
                    <span className="font-mono text-[11px] text-rose-300 shrink-0">
                      -{b.dropPercent}%
                      {b.ripeVerified
                        ? ` · BGP ${b.ripeVerified.visibilityStatus}`
                        : ""}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {wireSnapshot && wireSnapshot.dispatches.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-200">
                Latest Non-English &amp; Sector Dispatches
              </h2>
              <button
                type="button"
                onClick={() => onNavigate("wires")}
                className="text-xs text-amber-400 hover:text-amber-300"
              >
                View all {wireSnapshot.dispatches.length} dispatches
              </button>
            </div>
            <div className="divide-y divide-[#1E2736] border border-[#1E2736] rounded-lg bg-[#11161F]">
              {wireSnapshot.dispatches
                .filter((d) => d.language !== "EN" || d.sector !== "News")
                .slice(0, 6)
                .map((d) => (
                  <div
                    key={d.id}
                    className="px-4 py-3 flex items-start justify-between gap-4"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="font-mono text-[11px] text-slate-400">
                        {d.language} · {d.sector} · {d.sourceName} ·{" "}
                        {formatTimestamp(d.publishedAt)}
                      </div>
                      <a
                        href={d.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm text-slate-200 hover:text-amber-300 transition-colors block"
                      >
                        {d.titleEn || d.title}
                      </a>
                      {d.translated && d.titleEn && d.titleEn !== d.title && (
                        <p className="text-xs text-slate-500 leading-snug">
                          Original ({d.language}): {d.title}
                        </p>
                      )}
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-slate-500 shrink-0 mt-1" />
                  </div>
                ))}
            </div>
          </section>
        )}
      </div>
    )}

    {!analyzing && brief && (
      <div className="space-y-10 max-w-5xl">
        {/* Executive Thesis */}
        <section className="p-6 border border-[#243044] rounded-lg bg-[#11161F] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="font-mono text-xs text-slate-400">
              {formatTimestamp(brief.generatedAt)} ·{" "}
              {FOCUS_LENS_OPTIONS.find((f) => f.id === brief.focusLens)?.label} ·{" "}
              {brief.dispatchesAnalyzed} wires · {brief.bureausResponded}/
              {brief.bureausTotal} bureaus
              {brief.cached ? " · Cached" : ""}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onSaveBrief}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 bg-[#171F2C] hover:bg-[#1E293A] border border-[#2A374C] rounded-md transition-colors"
              >
                <Bookmark className="w-3.5 h-3.5" />
                <span>Archive Brief</span>
              </button>
            </div>
          </div>
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-100 leading-snug">
            {brief.customQuery
              ? `Target Angle: ${brief.customQuery}`
              : "Cross-Lingual & Negative-Space Synthesis"}
          </h1>
          <p className="text-base text-slate-200 leading-relaxed">
            {brief.executiveThesis}
          </p>
        </section>

        {/* Section 1: Structural Omissions */}
        <section className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-slate-100">
              01. Structural Omissions — What Isn&apos;t Being Said
            </h2>
            <p className="text-xs text-slate-400">
              Narratives active in specific regional wires that are absent or understated
              in peer language bureaus.
            </p>
          </div>
          <div className="divide-y divide-[#1E2736] border border-[#1E2736] rounded-lg bg-[#11161F]">
            {brief.omissions.map((item, idx) => (
              <div key={`${item.topic}-${idx}`} className="p-6 space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-base font-semibold text-slate-100">
                    {item.topic}
                  </h3>
                  <span className="font-mono text-xs text-amber-400">
                    Confidence: {item.confidence}
                  </span>
                </div>
                <div className="font-mono text-xs text-slate-400">
                  Reporting: {item.reportingBureaus.join(", ") || "None"} · Silent:{" "}
                  {item.silentBureaus.join(", ") || "None"}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-1">
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-slate-300">
                      Observed Regional Reporting
                    </div>
                    <p className="text-sm text-slate-300 leading-relaxed">
                      {item.whatIsReported}
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-amber-300">
                      Conspicuous Omission / Softening
                    </div>
                    <p className="text-sm text-slate-200 leading-relaxed">
                      {item.whatIsOmitted}
                    </p>
                  </div>
                </div>
                <div className="pt-2 border-t border-[#1A2230] text-xs text-slate-400 leading-relaxed">
                  <span className="text-slate-200 font-medium">Analytical weight: </span>
                  {item.omissionSignificance}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Section 2: Adjacent Anomalies */}
        <section className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-slate-100">
              02. Adjacent Anomalies — Peripheral Signals
            </h2>
            <p className="text-xs text-slate-400">
              Secondary operational, logistics, airspace/telecom wake, financial, or
              regulatory stories corroborating unannounced shifts.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {brief.adjacentAnomalies.map((anom, idx) => (
              <div
                key={`${anom.headline}-${idx}`}
                className="p-5 border border-[#1E2736] rounded-lg bg-[#11161F] space-y-3"
              >
                <div className="font-mono text-xs text-slate-400">
                  Bureaus: {anom.languagesInvolved.join(" · ")}
                </div>
                <h3 className="text-base font-semibold text-slate-100">
                  {anom.headline}
                </h3>
                <p className="text-sm text-slate-300 leading-relaxed">
                  {anom.divergenceMechanism}
                </p>
                <div className="space-y-1 pt-1">
                  <div className="text-xs font-semibold text-slate-300">
                    Adjacent Indicators
                  </div>
                  <ul className="space-y-1">
                    {anom.adjacentIndicators.map((ind) => (
                      <li key={ind} className="text-xs text-slate-400">
                        - {ind}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="pt-2 border-t border-[#1A2230] text-xs text-slate-300 leading-relaxed">
                  <span className="text-amber-300 font-medium">Implication: </span>
                  {anom.whyItMatters}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Section 3: Inferred Forward Angles */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-slate-100">
                03. Inferred Forward Angles &amp; Watch Indicators
              </h2>
              <p className="text-xs text-slate-400">
                Automatically logged into Prediction Ledger for longitudinal grading.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("ledger")}
              className="text-xs text-amber-400 hover:text-amber-300"
            >
              Open Timeline &amp; Ledger ({ledger.length})
            </button>
          </div>
          <div className="divide-y divide-[#1E2736] border border-[#1E2736] rounded-lg bg-[#11161F]">
            {brief.forwardAngles.map((angle, idx) => (
              <div key={`${angle.trajectoryTitle}-${idx}`} className="p-6 space-y-3">
                <div className="font-mono text-xs text-amber-400">
                  {angle.horizon} Horizon · Confidence: {angle.confidence}
                </div>
                <h3 className="text-base font-semibold text-slate-100">
                  {angle.trajectoryTitle}
                </h3>
                <p className="text-sm text-slate-300 leading-relaxed">
                  {angle.inferredMechanism}
                </p>
                <div className="pt-1 space-y-1">
                  <div className="text-xs font-semibold text-slate-300">
                    Observable Watch Indicators
                  </div>
                  <ul className="space-y-1">
                    {angle.watchIndicators.map((wi) => (
                      <li key={wi} className="font-mono text-xs text-slate-400">
                        - {wi}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Section 4: Precedent Analogs -> New Angles */}
        {brief.precedentAnalogs && brief.precedentAnalogs.length > 0 && (
          <section className="space-y-4">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-slate-100">
                04. Historical Precedent Analogs &rarr; Projected New Angles
              </h2>
              <p className="text-xs text-slate-400">
                Maps shared relative points from the historical corpus against today&apos;s
                delta to project non-consensus developments.
              </p>
            </div>
            <div className="divide-y divide-[#1E2736] border border-[#1E2736] rounded-lg bg-[#11161F]">
              {brief.precedentAnalogs.map((pa, idx) => (
                <div
                  key={`${pa.historicalPrecedent}-${idx}`}
                  className="p-6 space-y-3"
                >
                  <div className="font-mono text-xs text-emerald-400">
                    Precedent Window: {pa.historicalWindow}
                  </div>
                  <h3 className="text-base font-semibold text-slate-100">
                    {pa.historicalPrecedent}
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    <div className="space-y-1">
                      <div className="font-semibold text-slate-300">
                        Shared Relative Points
                      </div>
                      <ul className="space-y-1">
                        {pa.sharedRelativePoints.map((pt) => (
                          <li key={pt} className="text-slate-400 leading-relaxed">
                            - {pt}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="space-y-1">
                      <div className="font-semibold text-amber-300">
                        What Differs Today
                      </div>
                      <p className="text-slate-300 leading-relaxed">
                        {pa.deltaInTodaysSignal}
                      </p>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-[#1A2230] text-sm text-slate-200 leading-relaxed">
                    <span className="text-sky-300 font-medium">Inferred New Angle: </span>
                    {pa.inferredNewAngle}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Section 5: Novel Phenomena — Coined Operational Dialect */}
        {brief.novelPhenomena && brief.novelPhenomena.length > 0 && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="space-y-1">
                <h2 className="text-lg font-semibold text-slate-100">
                  05. Novel Phenomena — Dialect Gap Synthesis
                </h2>
                <p className="text-xs text-slate-400">
                  Operational terms coined for unprecedented cross-domain anomalies and
                  stored in Horus&apos;s learned glossary.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("ledger")}
                className="text-xs text-amber-400 hover:text-amber-300"
              >
                Open Learned Dialect Glossary
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {brief.novelPhenomena.map((np, idx) => (
                <div
                  key={`${np.coinedOperationalTerm}-${idx}`}
                  className="p-5 border border-amber-500/35 rounded-lg bg-[#131822] space-y-3"
                >
                  <div className="font-mono text-xs text-amber-400">
                    Anomaly Cluster: {np.anomalyCluster}
                  </div>
                  <h3 className="text-base font-semibold text-amber-300">
                    &ldquo;{np.coinedOperationalTerm}&rdquo;
                  </h3>
                  <p className="text-sm text-slate-100 leading-relaxed">
                    {np.plainDefinition}
                  </p>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    <span className="text-slate-200 font-medium">
                      Why standard terms fail:{" "}
                    </span>
                    {np.whyStandardDialectFails}
                  </p>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    <span className="text-slate-300 font-medium">Mechanics: </span>
                    {np.structuralMechanics}
                  </p>
                  <ul className="space-y-1 pt-1 border-t border-[#1F293A]">
                    {np.watchIndicators.map((wi) => (
                      <li key={wi} className="font-mono text-[11px] text-slate-400">
                        - {wi}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Grounded Web Citations */}
        {brief.groundedSources.length > 0 && (
          <section className="space-y-3 pt-2">
            <h2 className="text-sm font-semibold text-slate-200">
              Grounded Cross-Check Citations
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {brief.groundedSources.map((src) => (
                <a
                  key={src.url}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 border border-[#1E2736] rounded-md bg-[#11161F] hover:border-[#2E3C54] transition-colors"
                >
                  <span className="text-xs text-slate-300 truncate">
                    {src.title || src.url}
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                </a>
              ))}
            </div>
          </section>
        )}
      </div>
    )}
    </>
  );
}
