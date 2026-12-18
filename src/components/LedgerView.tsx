import { useMemo, useState } from "react";
import { ArrowUpRight, BookOpen, History, RefreshCw } from "lucide-react";
import type {
  HistoricalBackfillSnapshot,
  HistoricalCorpusStats,
  LearnedDialectEntry,
  MacroEscalationChain,
  NovelAnomalySignal,
  PersistentTimelineEvent,
  PrecedentAnalogMatch,
  PredictionLedgerEntry,
} from "../types";

interface LedgerViewProps {
  ledger: PredictionLedgerEntry[];
  timeline: PersistentTimelineEvent[];
  macroChains: MacroEscalationChain[];
  backfill: HistoricalBackfillSnapshot | null;
  corpusStats: HistoricalCorpusStats | null;
  precedentMatches: PrecedentAnalogMatch[];
  noveltyAlerts: NovelAnomalySignal[];
  learnedDialects: LearnedDialectEntry[];
  sweeping: boolean;
  backfilling: boolean;
  indexingCorpus: boolean;
  onSweep: () => void;
  onBackfill: (days: number) => void;
  onIndexCorpus: (days: number) => void;
  onUpdateStatus: (id: string, status: PredictionLedgerEntry["status"]) => void;
}

type SubView = "precedents" | "chains" | "history" | "ledger";

function formatDate(iso?: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function LedgerView({
  ledger,
  timeline,
  macroChains,
  backfill,
  corpusStats,
  precedentMatches,
  noveltyAlerts,
  learnedDialects,
  sweeping,
  backfilling,
  indexingCorpus,
  onSweep,
  onBackfill,
  onIndexCorpus,
  onUpdateStatus,
}: LedgerViewProps) {
  const [subView, setSubView] = useState<SubView>("precedents");
  const [corridorFilter, setCorridorFilter] = useState<string>("ALL");

  const stats = useMemo(() => {
    const corroborated = ledger.filter((l) => l.status === "Corroborated").length;
    const invalidated = ledger.filter((l) => l.status === "Invalidated").length;
    const resolved = corroborated + invalidated;
    const byConfidence = (["High", "Medium", "Low"] as const).map((confidence) => {
      const rows = ledger.filter((l) => l.confidence === confidence);
      const c = rows.filter((l) => l.status === "Corroborated").length;
      const inv = rows.filter((l) => l.status === "Invalidated").length;
      return {
        confidence,
        total: rows.length,
        resolved: c + inv,
        hitRate: c + inv > 0 ? Math.round((c / (c + inv)) * 100) : null,
      };
    });
    return {
      total: ledger.length,
      active: ledger.filter((l) => l.status === "Active").length,
      corroborated,
      invalidated,
      resolved,
      hitRate: resolved > 0 ? Math.round((corroborated / resolved) * 100) : null,
      byConfidence,
    };
  }, [ledger]);

  const corridors = useMemo(() => {
    const set = new Set<string>();
    for (const ev of timeline) set.add(ev.corridor);
    if (backfill) {
      for (const h of backfill.worldEvents) set.add(h.corridor);
    }
    return ["ALL", ...Array.from(set).sort()];
  }, [backfill, timeline]);

  const filteredTimeline = useMemo(() => {
    if (corridorFilter === "ALL") return timeline;
    return timeline.filter((t) => t.corridor === corridorFilter);
  }, [corridorFilter, timeline]);

  const filteredWorldEvents = useMemo(() => {
    if (!backfill) return [];
    if (corridorFilter === "ALL") return backfill.worldEvents;
    return backfill.worldEvents.filter((h) => h.corridor === corridorFilter);
  }, [backfill, corridorFilter]);

  return (
    <div className="space-y-8 max-w-6xl">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#1E2736] pb-5">
        <div className="space-y-1">
          <p className="font-mono text-xs text-amber-400">
            Pre-Indexed Historical Corpus ({corpusStats?.totalEvents ?? 0} Events /{" "}
            {corpusStats?.daysIndexed ?? 0}d) · Precedent Matcher · Learned Dialect Lexicon
          </p>
          <h1 className="text-2xl font-semibold text-slate-100">
            Historical Precedents, Dialect Gaps &amp; Timeline
          </h1>
          <p className="text-xs text-slate-400 max-w-3xl leading-relaxed">
            Matches live wire and wake signatures against a pre-indexed multi-month historical
            corpus + strategic archetypes. Flags novel cross-domain combinations lacking historical
            precedent so the LLM coins new operational vocabulary and saves it for future runs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onIndexCorpus(360)}
            disabled={indexingCorpus}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-100 bg-[#17202D] hover:bg-[#1E2A3B] border border-[#2A374C] rounded-md transition-colors disabled:opacity-50"
          >
            <BookOpen className={`w-3.5 h-3.5 ${indexingCorpus ? "animate-spin" : ""}`} />
            <span>{indexingCorpus ? "Indexing Corpus..." : "Index 360d Corpus (0 AI)"}</span>
          </button>
          <button
            type="button"
            onClick={() => onBackfill(14)}
            disabled={backfilling}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-300 bg-[#11161F] hover:bg-[#171E2B] border border-[#232D3F] rounded-md transition-colors disabled:opacity-50"
          >
            <History className={`w-3.5 h-3.5 ${backfilling ? "animate-spin" : ""}`} />
            <span>{backfilling ? "Syncing..." : "14d Precursor Sync"}</span>
          </button>
          <button
            type="button"
            onClick={onSweep}
            disabled={sweeping || ledger.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0B0E14] bg-amber-400 hover:bg-amber-300 disabled:opacity-50 rounded-md transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${sweeping ? "animate-spin" : ""}`} />
            <span>{sweeping ? "Sweeping..." : "Sweep Ledger"}</span>
          </button>
        </div>
      </div>

      {/* Sub-Navigation & Corridor Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-6 overflow-x-auto">
          {(
            [
              {
                id: "precedents",
                label: `Precedents & Novel Dialect (${precedentMatches.length} / ${noveltyAlerts.length})`,
              },
              {
                id: "chains",
                label: `Macro Chains & Timeline (${macroChains.length} / ${timeline.length})`,
              },
              {
                id: "history",
                label: `14d Backfill (${backfill?.worldEvents.length ?? 0})`,
              },
              { id: "ledger", label: `Prediction Ledger (${ledger.length})` },
            ] as const
          ).map((tab) => {
            const active = subView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubView(tab.id)}
                className={`pb-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? "text-amber-300 border-amber-400"
                    : "text-slate-400 border-transparent hover:text-slate-200"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {(subView === "chains" || subView === "history") && (
          <div className="flex items-center gap-2 shrink-0">
            <label htmlFor="corridor-filter" className="text-xs text-slate-400">
              Corridor
            </label>
            <select
              id="corridor-filter"
              value={corridorFilter}
              onChange={(e) => setCorridorFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-[#11161F] border border-[#232D3F] rounded-md text-slate-200 focus:outline-none focus:border-amber-400"
            >
              {corridors.map((c) => (
                <option key={c} value={c}>
                  {c === "ALL" ? "All Strategic Corridors" : c}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* SUBVIEW 1: PRECEDENT ANALOG MATCHER, NOVEL DIALECT GAPS & LEARNED GLOSSARY */}
      {subView === "precedents" && (
        <div className="space-y-8">
          {/* Corpus Overview Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="p-4 border border-[#1E2736] rounded-lg bg-[#11161F]">
              <div className="text-xs text-slate-400">Pre-Indexed Events</div>
              <div className="font-mono text-2xl font-semibold text-slate-100 mt-1">
                {corpusStats?.totalEvents ?? 0}
              </div>
              <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                {corpusStats?.oldestDate && corpusStats?.newestDate
                  ? `${corpusStats.oldestDate} .. ${corpusStats.newestDate}`
                  : "Indexing on boot..."}
              </div>
            </div>
            <div className="p-4 border border-[#1E2736] rounded-lg bg-[#11161F]">
              <div className="text-xs text-slate-400">Historical Precedents Matched</div>
              <div className="font-mono text-2xl font-semibold text-emerald-400 mt-1">
                {precedentMatches.length}
              </div>
              <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                {corpusStats?.archetypesCount ?? 10} archetypes + corpus clusters
              </div>
            </div>
            <div className="p-4 border border-[#1E2736] rounded-lg bg-[#11161F]">
              <div className="text-xs text-slate-400">Novel Dialect Gaps</div>
              <div className="font-mono text-2xl font-semibold text-amber-300 mt-1">
                {noveltyAlerts.length}
              </div>
              <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                Low/zero corpus co-occurrence
              </div>
            </div>
            <div className="p-4 border border-[#1E2736] rounded-lg bg-[#11161F]">
              <div className="text-xs text-slate-400">Learned Dialect Terms</div>
              <div className="font-mono text-2xl font-semibold text-sky-300 mt-1">
                {learnedDialects.length}
              </div>
              <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                Coined by Gemini &amp; persisted
              </div>
            </div>
          </div>

          {/* Uncharted Novel Anomalies / Dialect Gaps */}
          <section className="space-y-3">
            <div className="space-y-0.5">
              <h2 className="text-lg font-semibold text-slate-100">
                Uncharted Novel Anomalies — Dialect Gaps Detected
              </h2>
              <p className="text-xs text-slate-400">
                Real live multi-domain convergences whose cross-domain axes rarely or never
                co-occurred in the indexed historical corpus. Gemini fills these gaps by coining
                operational terms when you run an Anomaly Scan.
              </p>
            </div>

            {noveltyAlerts.length === 0 ? (
              <div className="p-6 border border-[#1E2736] rounded-lg bg-[#11161F] text-sm text-slate-400">
                All active multi-domain alerts currently fall within known historical patterns.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {noveltyAlerts.map((na) => (
                  <div
                    key={na.id}
                    className="p-5 border border-amber-500/35 rounded-lg bg-[#131822] space-y-3"
                  >
                    <div className="font-mono text-xs text-amber-400">
                      Novelty Score: {na.noveltyScore}% · {na.corridor} · Corpus Co-Occurrences:{" "}
                      {na.corpusCoOccurrences}
                    </div>
                    <h3 className="text-base font-semibold text-slate-100">{na.title}</h3>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {na.vocabularyGapReason}
                    </p>
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-slate-300">
                        Observed Telemetry Signature
                      </div>
                      <ul className="space-y-1">
                        {na.rawTelemetrySignature.map((sig) => (
                          <li key={sig} className="font-mono text-[11px] text-slate-400">
                            - {sig}
                          </li>
                        ))}
                      </ul>
                    </div>
                    {na.matchedLearnedDialect && (
                      <div className="pt-2 border-t border-[#1F293A] text-xs space-y-0.5">
                        <div className="font-mono text-emerald-300">
                          Matched Learned Term: &ldquo;{na.matchedLearnedDialect.term}&rdquo;
                        </div>
                        <p className="text-slate-300">{na.matchedLearnedDialect.definition}</p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Matched Historical Precedents */}
          <section className="space-y-3">
            <div className="space-y-0.5">
              <h2 className="text-lg font-semibold text-slate-100">
                Matched Historical Precedent Analogs (Relative Points)
              </h2>
              <p className="text-xs text-slate-400">
                Structural signatures in today&apos;s news and wakes that match curated multi-domain
                archetypes or historical windows inside the indexed archive.
              </p>
            </div>

            {precedentMatches.length === 0 ? (
              <div className="p-6 border border-[#1E2736] rounded-lg bg-[#11161F] text-sm text-slate-400">
                Awaiting background poll to score live signals against the indexed historical
                corpus.
              </div>
            ) : (
              <div className="divide-y divide-[#1E2736] border border-[#1E2736] rounded-lg bg-[#11161F]">
                {precedentMatches.map((pm) => (
                  <div key={pm.id} className="p-5 space-y-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="text-base font-semibold text-slate-100">
                        {pm.historicalTitle}
                      </h3>
                      <span className="font-mono text-xs text-emerald-400">
                        {pm.similarityScore}% structural match · {pm.sourceType}
                      </span>
                    </div>
                    <div className="font-mono text-xs text-slate-400">
                      Window: {pm.historicalWindow} · Corridor: {pm.corridor}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                      <div className="space-y-1">
                        <div className="font-semibold text-slate-300">
                          Shared Relative Structural Points
                        </div>
                        <ul className="space-y-1">
                          {pm.sharedRelativePoints.map((pt) => (
                            <li key={pt} className="text-slate-400 leading-relaxed">
                              - {pt}
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div className="space-y-2">
                        <div>
                          <span className="font-semibold text-amber-300">Delta Today: </span>
                          <span className="text-slate-300">{pm.divergentDeltaToday}</span>
                        </div>
                        <div>
                          <span className="font-semibold text-slate-300">
                            Historical Outcome:{" "}
                          </span>
                          <span className="text-slate-400">{pm.historicalOutcome}</span>
                        </div>
                      </div>
                    </div>
                    <div className="pt-2 border-t border-[#1A2230] text-xs text-slate-200">
                      <span className="text-sky-300 font-medium">Projected Angle Seed: </span>
                      {pm.projectedAngleSeed}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Learned Operational Dialect Glossary */}
          <section className="space-y-3">
            <div className="space-y-0.5">
              <h2 className="text-lg font-semibold text-slate-100">
                Horus Learned Operational Dialect Glossary ({learnedDialects.length})
              </h2>
              <p className="text-xs text-slate-400">
                Vocabulary coined across Anomaly Scans whenever unprecedented anomalies needed new
                analytical language. Reused automatically when similar cross-domain signatures
                reappear.
              </p>
            </div>

            {learnedDialects.length === 0 ? (
              <div className="p-6 border border-[#1E2736] rounded-lg bg-[#11161F] text-sm text-slate-400">
                No custom dialect terms learned yet. Run an Anomaly Scan in the Intelligence Brief
                tab so Gemini can name and define active uncharted phenomena.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {learnedDialects.map((ld) => (
                  <div
                    key={ld.id}
                    className="p-5 border border-[#1E2736] rounded-lg bg-[#11161F] space-y-2"
                  >
                    <div className="font-mono text-[11px] text-sky-300">
                      {ld.corridor} · Seen {ld.usageCount}x · Coined {formatDate(ld.coinedAt)}
                    </div>
                    <h3 className="text-base font-semibold text-amber-300">
                      &ldquo;{ld.coinedTerm}&rdquo;
                    </h3>
                    <p className="text-sm text-slate-200 leading-relaxed">{ld.plainDefinition}</p>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      <span className="text-slate-300 font-medium">Gap filled: </span>
                      {ld.whyStandardDialectFails}
                    </p>
                    <div className="font-mono text-[11px] text-slate-500 pt-1">
                      Axes: {ld.signatureAxes.join(" + ")}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* SUBVIEW 2: MACRO ESCALATION CHAINS & PERSISTENT TIMELINE */}
      {subView === "chains" && (
        <div className="space-y-8">
          <section className="space-y-4">
            <div className="flex items-baseline justify-between gap-4">
              <div className="space-y-0.5">
                <h2 className="text-lg font-semibold text-slate-100">
                  Cross-Temporal Macro Escalation Chains
                </h2>
                <p className="text-xs text-slate-400">
                  Correlates historical precursor dates with persistent multi-domain live anomalies
                  along the same strategic corridor.
                </p>
              </div>
              {backfill && (
                <span className="font-mono text-xs text-slate-500">
                  Archive synced {formatDate(backfill.fetchedAt)}
                </span>
              )}
            </div>

            {macroChains.length === 0 ? (
              <div className="p-6 border border-[#1E2736] rounded-lg bg-[#11161F] text-sm text-slate-400">
                No cross-temporal escalation chains linked yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {macroChains.map((chain) => (
                  <div
                    key={chain.id}
                    className="p-5 border border-[#263246] rounded-lg bg-[#11161F] space-y-3"
                  >
                    <div className="font-mono text-xs text-amber-400">
                      {chain.severity} · {chain.corridor} · {chain.spanDays}d window ·{" "}
                      {chain.domainsInvolved.join(" + ")}
                    </div>
                    <h3 className="text-base font-semibold text-slate-100">{chain.title}</h3>
                    <p className="text-sm text-slate-300 leading-relaxed">{chain.synthesis}</p>
                    <div className="pt-2 border-t border-[#1A2230] space-y-1.5">
                      <div className="text-xs font-semibold text-slate-300">
                        Chronological Sequence ({chain.linkedEvents.length})
                      </div>
                      <ul className="space-y-1.5">
                        {chain.linkedEvents.map((ev, i) => (
                          <li
                            key={`${chain.id}-${i}`}
                            className="text-xs text-slate-300 leading-relaxed"
                          >
                            <span className="font-mono text-slate-400">
                              {ev.date} · {ev.kind}:
                            </span>{" "}
                            {ev.summary}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-4">
            <div className="space-y-0.5">
              <h2 className="text-lg font-semibold text-slate-100">
                Persistent Longitudinal Event Timeline ({filteredTimeline.length})
              </h2>
              <p className="text-xs text-slate-400">
                Deduplicated telemetry events tracked across server cycles with recurrence counts.
              </p>
            </div>

            {filteredTimeline.length === 0 ? (
              <div className="p-6 border border-[#1E2736] rounded-lg bg-[#11161F] text-sm text-slate-400">
                No persistent timeline events recorded for this filter yet.
              </div>
            ) : (
              <div className="overflow-x-auto border border-[#1E2736] rounded-lg bg-[#11161F]">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#1E2736] text-xs font-semibold text-slate-400">
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4">Corridor</th>
                      <th className="py-3 px-4">Event &amp; Detail</th>
                      <th className="py-3 px-4 text-right">Hits</th>
                      <th className="py-3 px-4 text-right">Last Seen</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E2736] text-xs">
                    {filteredTimeline.slice(0, 60).map((ev) => (
                      <tr key={ev.id} className="hover:bg-[#151C28]">
                        <td className="py-3 px-4 font-mono whitespace-nowrap">
                          <span
                            className={
                              ev.severity === "High"
                                ? "text-amber-400"
                                : ev.severity === "Moderate"
                                ? "text-sky-300"
                                : "text-slate-400"
                            }
                          >
                            {ev.kind}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                          {ev.corridor}
                        </td>
                        <td className="py-3 px-4 min-w-[280px]">
                          <div className="font-medium text-slate-100">{ev.title}</div>
                          <div className="text-slate-400 mt-0.5 leading-relaxed">{ev.detail}</div>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-300 text-right whitespace-nowrap">
                          {ev.occurrenceCount}x
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-500 text-right whitespace-nowrap">
                          {formatDate(ev.lastSeenAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* SUBVIEW 3: HISTORICAL ARCHIVE BACKFILL */}
      {subView === "history" && (
        <div className="space-y-8">
          {!backfill ? (
            <div className="p-8 border border-[#1E2736] rounded-lg bg-[#11161F] space-y-3">
              <h2 className="text-base font-semibold text-slate-100">
                14-Day Precursor Sync Not Loaded Yet
              </h2>
              <p className="text-sm text-slate-400 max-w-2xl">
                Pull real recent chronology, 7-day recurring IODA internet outages, 30-day USGS
                M5.0+ earthquakes, and 7-day non-English Wikimedia attention accelerations.
              </p>
              <button
                type="button"
                onClick={() => onBackfill(14)}
                disabled={backfilling}
                className="px-4 py-2 text-xs font-semibold text-[#0B0E14] bg-amber-400 hover:bg-amber-300 rounded-md"
              >
                {backfilling ? "Syncing..." : "Sync 14-Day Precursors"}
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="p-4 border border-[#1E2736] rounded-lg bg-[#11161F]">
                  <div className="text-xs text-slate-400">
                    World Events ({backfill.daysCovered}d)
                  </div>
                  <div className="font-mono text-2xl font-semibold text-slate-100 mt-1">
                    {backfill.worldEvents.length}
                  </div>
                </div>
                <div className="p-4 border border-[#1E2736] rounded-lg bg-[#11161F]">
                  <div className="text-xs text-slate-400">7d Recurring IODA Hits</div>
                  <div className="font-mono text-2xl font-semibold text-rose-300 mt-1">
                    {backfill.recurringBlackouts.length}
                  </div>
                </div>
                <div className="p-4 border border-[#1E2736] rounded-lg bg-[#11161F]">
                  <div className="text-xs text-slate-400">7d Wiki Accelerations</div>
                  <div className="font-mono text-2xl font-semibold text-amber-300 mt-1">
                    {backfill.wikiAccelerations.length}
                  </div>
                </div>
                <div className="p-4 border border-[#1E2736] rounded-lg bg-[#11161F]">
                  <div className="text-xs text-slate-400">30d M5.0+ Seismic</div>
                  <div className="font-mono text-2xl font-semibold text-sky-300 mt-1">
                    {backfill.seismic30d.length}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <section className="border border-[#1E2736] rounded-lg bg-[#11161F] p-5 space-y-3">
                  <div className="space-y-0.5">
                    <h2 className="text-sm font-semibold text-slate-100">
                      7-Day Recurring IODA Blackouts
                    </h2>
                    <p className="text-xs text-slate-400">
                      ASNs and regions experiencing repeated infrastructure drops over the last 7
                      days.
                    </p>
                  </div>
                  <div className="divide-y divide-[#1E2736] text-xs">
                    {backfill.recurringBlackouts.slice(0, 12).map((r) => (
                      <div
                        key={r.entityCode}
                        className="py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-slate-200 font-medium truncate">{r.entityName}</div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {r.datasources.join(", ")} · Last {formatDate(r.lastSeen)}
                          </div>
                        </div>
                        <div className="font-mono text-right shrink-0">
                          <div className="text-rose-300">-{r.maxDropPercent}%</div>
                          <div className="text-[11px] text-slate-400">{r.hitCount} alerts</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="border border-[#1E2736] rounded-lg bg-[#11161F] p-5 space-y-3">
                  <div className="space-y-0.5">
                    <h2 className="text-sm font-semibold text-slate-100">
                      7-Day Cross-Lingual Wikimedia Accelerations
                    </h2>
                    <p className="text-xs text-slate-400">
                      Topics holding top regional Wikipedia readership across multiple consecutive
                      days (AR, RU, ZH, JA, EN).
                    </p>
                  </div>
                  <div className="divide-y divide-[#1E2736] text-xs">
                    {backfill.wikiAccelerations.slice(0, 12).map((w) => (
                      <div
                        key={`${w.language}-${w.article}`}
                        className="py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <a
                            href={w.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-slate-200 hover:text-amber-300 font-medium truncate max-w-full"
                          >
                            <span className="font-mono text-amber-400 mr-1">[{w.language}]</span>
                            <span className="truncate">{w.article}</span>
                            <ArrowUpRight className="w-3 h-3 shrink-0" />
                          </a>
                          <div className="font-mono text-[11px] text-slate-500">
                            {w.daysInTop}d in top · Latest {w.latestViews.toLocaleString()} views
                          </div>
                        </div>
                        <div className="font-mono text-amber-300 shrink-0">
                          {w.peakViews.toLocaleString()} peak
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>

              <section className="space-y-3">
                <h2 className="text-base font-semibold text-slate-100">
                  Recent Dated World Chronology ({filteredWorldEvents.length} events)
                </h2>
                <div className="divide-y divide-[#1E2736] border border-[#1E2736] rounded-lg bg-[#11161F]">
                  {filteredWorldEvents.slice(0, 60).map((ev) => (
                    <div key={ev.id} className="px-5 py-3.5 space-y-1">
                      <div className="font-mono text-[11px] text-slate-400">
                        {ev.date} · {ev.corridor} · {ev.category}
                      </div>
                      <p className="text-sm text-slate-200 leading-relaxed">{ev.summary}</p>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}
        </div>
      )}

      {/* SUBVIEW 4: PREDICTION LEDGER */}
      {subView === "ledger" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
            <div className="p-4 border border-[#1E2736] rounded-lg bg-[#11161F]">
              <div className="text-xs text-slate-400">Total Logged Angles</div>
              <div className="font-mono text-2xl font-semibold text-slate-100 mt-1">
                {stats.total}
              </div>
            </div>
            <div className="p-4 border border-[#1E2736] rounded-lg bg-[#11161F]">
              <div className="text-xs text-slate-400">Active / Watching</div>
              <div className="font-mono text-2xl font-semibold text-sky-300 mt-1">
                {stats.active}
              </div>
            </div>
            <div className="p-4 border border-[#1E2736] rounded-lg bg-[#11161F]">
              <div className="text-xs text-slate-400">Corroborated</div>
              <div className="font-mono text-2xl font-semibold text-emerald-400 mt-1">
                {stats.corroborated}
              </div>
            </div>
            <div className="p-4 border border-[#1E2736] rounded-lg bg-[#11161F]">
              <div className="text-xs text-slate-400">Invalidated</div>
              <div className="font-mono text-2xl font-semibold text-slate-400 mt-1">
                {stats.invalidated}
              </div>
            </div>
            <div className="p-4 border border-[#1E2736] rounded-lg bg-[#11161F]">
              <div className="text-xs text-slate-400">Resolved Hit Rate</div>
              <div className="font-mono text-2xl font-semibold text-amber-300 mt-1">
                {stats.hitRate === null ? "—" : `${stats.hitRate}%`}
                <span className="text-xs text-slate-500 ml-1">({stats.resolved} resolved)</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-4 font-mono text-[11px] text-slate-400">
            {stats.byConfidence.map((c) => (
              <span key={c.confidence}>
                {c.confidence}: {c.hitRate === null ? "—" : `${c.hitRate}%`} hit rate ({c.resolved}/
                {c.total} resolved)
              </span>
            ))}
          </div>

          {ledger.length === 0 ? (
            <div className="p-8 border border-[#1E2736] rounded-lg bg-[#11161F] text-sm text-slate-400">
              No inferred forward angles logged             yet. Run an Anomaly Scan in the Intelligence Brief tab to start tracking falsifiable trajectories over time.
            </div>
          ) : (
            <div className="divide-y divide-[#1E2736] border border-[#1E2736] rounded-lg bg-[#11161F]">
              {ledger.map((item) => (
                <div key={item.id} className="p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="font-mono text-xs text-slate-400">
                      {item.horizon} · Confidence: {item.confidence} · Logged{" "}
                      {formatDate(item.createdAt)}
                      {item.lastCheckedAt ? ` · Checked ${formatDate(item.lastCheckedAt)}` : ""}
                      {typeof item.thresholdTotal === "number"
                        ? ` · Thresholds now ${item.thresholdMetCount ?? 0}/${item.thresholdTotal} · hit during window ${
                            item.thresholdEverHitCount ?? 0
                          }/${item.thresholdTotal}`
                        : ""}
                      {item.expired ? " · Expired" : ""}
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-mono text-xs font-medium ${
                          item.status === "Corroborated"
                            ? "text-emerald-400"
                            : item.status === "Invalidated"
                            ? "text-slate-500"
                            : "text-amber-300"
                        }`}
                      >
                        Status: {item.status}
                      </span>
                      <select
                        aria-label="Update prediction status"
                        value={item.status}
                        onChange={(e) =>
                          onUpdateStatus(
                            item.id,
                            e.target.value as PredictionLedgerEntry["status"]
                          )
                        }
                        className="px-2.5 py-1 text-xs bg-[#0D1119] border border-[#232D3F] rounded text-slate-200 focus:outline-none focus:border-amber-400"
                      >
                        <option value="Active">Active</option>
                        <option value="Corroborated">Corroborated</option>
                        <option value="Invalidated">Invalidated</option>
                      </select>
                    </div>
                  </div>

                  <h2 className="text-base font-semibold text-slate-100">{item.trajectoryTitle}</h2>
                  <p className="text-sm text-slate-300 leading-relaxed">{item.inferredMechanism}</p>

                  {item.outcomeNote && (
                    <div
                      className={`font-mono tabular-nums text-[11px] ${
                        item.status === "Corroborated" ? "text-emerald-300" : "text-slate-400"
                      }`}
                    >
                      {item.outcomeNote}
                    </div>
                  )}
                  {item.autoScoreSummary && (
                    <div className="font-mono tabular-nums text-[11px] text-sky-300">
                      {item.autoScoreSummary}
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-1">
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-slate-300">
                        Watch Indicators &amp; Threshold Checks
                      </div>
                      {item.indicatorChecks && item.indicatorChecks.length > 0 ? (
                        <ul className="space-y-1.5">
                          {item.indicatorChecks.map((chk, idx) => (
                            <li key={`${chk.indicator}-${idx}`} className="font-mono text-xs">
                              <span
                                className={
                                  chk.met === true
                                    ? "text-emerald-400"
                                    : chk.met === false
                                    ? "text-rose-400"
                                    : "text-slate-500"
                                }
                              >
                                {chk.met === true ? "✓" : chk.met === false ? "✗" : "—"}
                              </span>{" "}
                              <span className="text-slate-300">{chk.indicator}</span>
                              {chk.met !== null && chk.liveValue !== undefined && (
                                <span className="text-slate-500">
                                  {" "}
                                  — live {chk.liveValue} {chk.operator} {chk.threshold}
                                </span>
                              )}
                              <div className="text-[10px] text-slate-500 pl-4">
                                {chk.note}
                                {chk.firstHitAt
                                  ? ` First hit ${formatDate(chk.firstHitAt)}.`
                                  : ""}
                              </div>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <ul className="space-y-1">
                          {item.watchIndicators.map((wi) => (
                            <li key={wi} className="font-mono text-xs text-slate-400">
                              - {wi}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-emerald-300">
                        Live Matched Signals ({item.matchedSignals.length})
                      </div>
                      {item.matchedSignals.length === 0 ? (
                        <p className="text-xs text-slate-500">
                          No direct indicator overlap yet in current wire/wake window.
                        </p>
                      ) : (
                        <ul className="space-y-1">
                          {item.matchedSignals.map((m) => (
                            <li key={m} className="text-xs text-slate-300">
                              - {m}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
