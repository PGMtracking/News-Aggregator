import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Copy, Download, RefreshCw, Search, Trash2 } from "lucide-react";
import { BriefView } from "./components/BriefView";
import { LedgerView } from "./components/LedgerView";
import { RoadmapView } from "./components/RoadmapView";
import { SignalMatrixView } from "./components/SignalMatrixView";
import { WakeTelemetryView } from "./components/WakeTelemetryView";
import { WireFeedView } from "./components/WireFeedView";
import {
  ALL_LANGUAGES,
  FOCUS_LENS_OPTIONS,
  type FocusLens,
  type HistoricalBackfillSnapshot,
  type HistoricalCorpusStats,
  type IntelligenceBrief,
  type LanguageCode,
  type LearnedDialectEntry,
  type MacroEscalationChain,
  type NegativeSpaceSnapshot,
  type NovelAnomalySignal,
  type PersistentTimelineEvent,
  type PrecedentAnalogMatch,
  type PredictionLedgerEntry,
  type WireSnapshot,
} from "./types";

import { formatTimestamp } from "./format";

type ActiveTab = "brief" | "wakes" | "matrix" | "wires" | "ledger" | "roadmap";

const SAVED_BRIEFS_KEY = "horus_lens_saved_briefs_v1";

function loadSavedBriefs(): IntelligenceBrief[] {
  try {
    const raw = localStorage.getItem(SAVED_BRIEFS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("brief");
  const [focusLens, setFocusLens] = useState<FocusLens>("all");
  const [customQuery, setCustomQuery] = useState("");
  const [useLiveSearch, setUseLiveSearch] = useState(false);
  const [selectedLanguages, setSelectedLanguages] = useState<LanguageCode[]>(
    ALL_LANGUAGES.map((l) => l.code)
  );

  const [wireSnapshot, setWireSnapshot] = useState<WireSnapshot | null>(null);
  const [wiresLoading, setWiresLoading] = useState(true);
  const [wiresError, setWiresError] = useState<string | null>(null);

  const [signalsSnapshot, setSignalsSnapshot] = useState<NegativeSpaceSnapshot | null>(null);
  const [signalsLoading, setSignalsLoading] = useState(true);
  const [signalsError, setSignalsError] = useState<string | null>(null);
  const [pollingTracker, setPollingTracker] = useState(false);

  const [brief, setBrief] = useState<IntelligenceBrief | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);

  const [ledger, setLedger] = useState<PredictionLedgerEntry[]>([]);
  const [sweepingLedger, setSweepingLedger] = useState(false);

  const [timeline, setTimeline] = useState<PersistentTimelineEvent[]>([]);
  const [macroChains, setMacroChains] = useState<MacroEscalationChain[]>([]);
  const [backfill, setBackfill] = useState<HistoricalBackfillSnapshot | null>(null);
  const [backfillingHistory, setBackfillingHistory] = useState(false);

  const [corpusStats, setCorpusStats] = useState<HistoricalCorpusStats | null>(null);
  const [precedentMatches, setPrecedentMatches] = useState<PrecedentAnalogMatch[]>([]);
  const [noveltyAlerts, setNoveltyAlerts] = useState<NovelAnomalySignal[]>([]);
  const [learnedDialects, setLearnedDialects] = useState<LearnedDialectEntry[]>([]);
  const [indexingCorpus, setIndexingCorpus] = useState(false);

  const [exportingDossier, setExportingDossier] = useState(false);
  const [copiedDossier, setCopiedDossier] = useState(false);

  const [savedBriefs, setSavedBriefs] = useState<IntelligenceBrief[]>(loadSavedBriefs);

  const fetchWires = useCallback(async (forceRefresh = false) => {
    setWiresLoading(true);
    setWiresError(null);
    try {
      const res = await fetch(`/api/wires${forceRefresh ? "?refresh=true" : ""}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to load multilingual wire dispatches.");
      }
      setWireSnapshot(data as WireSnapshot);
    } catch (err) {
      setWiresError(err instanceof Error ? err.message : "Failed to fetch live wires.");
    } finally {
      setWiresLoading(false);
    }
  }, []);

  const fetchSignals = useCallback(async (forceRefresh = false) => {
    setSignalsLoading(true);
    setSignalsError(null);
    try {
      const res = await fetch(`/api/signals${forceRefresh ? "?refresh=true" : ""}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to load wake telemetry.");
      }
      setSignalsSnapshot(data as NegativeSpaceSnapshot);
    } catch (err) {
      setSignalsError(err instanceof Error ? err.message : "Failed to fetch live sensors.");
    } finally {
      setSignalsLoading(false);
    }
  }, []);

  const fetchCachedBriefAndLedger = useCallback(async () => {
    try {
      const [briefRes, ledgerRes, timelineRes] = await Promise.all([
        fetch("/api/brief/cached"),
        fetch("/api/ledger"),
        fetch("/api/timeline"),
      ]);
      if (briefRes.ok) {
        const bData = await briefRes.json();
        if (bData?.brief) setBrief(bData.brief as IntelligenceBrief);
      }
      if (ledgerRes.ok) {
        const lData = await ledgerRes.json();
        if (Array.isArray(lData?.ledger)) setLedger(lData.ledger);
      }
      if (timelineRes.ok) {
        const tData = await timelineRes.json();
        if (Array.isArray(tData?.timeline)) setTimeline(tData.timeline);
        if (Array.isArray(tData?.macroChains)) setMacroChains(tData.macroChains);
        if (tData?.backfill) setBackfill(tData.backfill as HistoricalBackfillSnapshot);
        if (tData?.corpusStats) setCorpusStats(tData.corpusStats as HistoricalCorpusStats);
        if (Array.isArray(tData?.precedentMatches)) setPrecedentMatches(tData.precedentMatches);
        if (Array.isArray(tData?.noveltyAlerts)) setNoveltyAlerts(tData.noveltyAlerts);
        if (Array.isArray(tData?.learnedDialects)) setLearnedDialects(tData.learnedDialects);
      }
    } catch {
      // Non-fatal boot preload
    }
  }, []);

  useEffect(() => {
    fetchWires(false);
    fetchSignals(false);
    fetchCachedBriefAndLedger();
  }, [fetchCachedBriefAndLedger, fetchSignals, fetchWires]);

  const handlePollTracker = useCallback(async () => {
    setPollingTracker(true);
    try {
      const res = await fetch("/api/tracker/poll", { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        setSignalsSnapshot(data as NegativeSpaceSnapshot);
      }
    } finally {
      setPollingTracker(false);
    }
  }, []);

  const runAnomalyScan = useCallback(
    async (forceRefresh = false) => {
      if (selectedLanguages.length === 0) {
        setAnalyzeError("Select at least one language bureau in the sidebar before scanning.");
        return;
      }

      setAnalyzing(true);
      setAnalyzeError(null);
      try {
        const res = await fetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            focusLens,
            customQuery: customQuery.trim() || undefined,
            useLiveSearch,
            activeLanguages: selectedLanguages,
            forceRefresh,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Anomaly inference failed.");
        }
        setBrief(data.brief as IntelligenceBrief);
        if (data.snapshot) setWireSnapshot(data.snapshot as WireSnapshot);
        if (data.signals) setSignalsSnapshot(data.signals as NegativeSpaceSnapshot);
        if (Array.isArray(data.ledger)) setLedger(data.ledger);
        if (activeTab === "roadmap" || activeTab === "wires") {
          setActiveTab("brief");
        }
      } catch (err) {
        setAnalyzeError(
          err instanceof Error ? err.message : "Unable to complete cross-lingual scan."
        );
      } finally {
        setAnalyzing(false);
      }
    },
    [activeTab, customQuery, focusLens, selectedLanguages, useLiveSearch]
  );

  const handleSweepLedger = useCallback(async () => {
    setSweepingLedger(true);
    try {
      const res = await fetch("/api/ledger/sweep", { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.ledger)) setLedger(data.ledger);
      }
    } finally {
      setSweepingLedger(false);
    }
  }, []);

  const handleUpdatePredictionStatus = useCallback(
    async (id: string, status: PredictionLedgerEntry["status"]) => {
      const res = await fetch(`/api/ledger/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.ledger)) setLedger(data.ledger);
      }
    },
    []
  );

  const handleBackfillHistory = useCallback(async (days: number) => {
    setBackfillingHistory(true);
    try {
      const res = await fetch("/api/history/backfill", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ days }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.backfill) setBackfill(data.backfill as HistoricalBackfillSnapshot);
        if (Array.isArray(data?.timeline)) setTimeline(data.timeline);
        if (Array.isArray(data?.macroChains)) setMacroChains(data.macroChains);
        if (data?.tracker) {
          setSignalsSnapshot((prev) => (prev ? { ...prev, tracker: data.tracker } : prev));
        }
      }
    } finally {
      setBackfillingHistory(false);
    }
  }, []);

  const handleIndexCorpus = useCallback(async (days: number) => {
    setIndexingCorpus(true);
    try {
      const res = await fetch("/api/corpus/index", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ days }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.corpusStats) setCorpusStats(data.corpusStats as HistoricalCorpusStats);
        if (Array.isArray(data?.precedentMatches)) setPrecedentMatches(data.precedentMatches);
        if (Array.isArray(data?.noveltyAlerts)) setNoveltyAlerts(data.noveltyAlerts);
        if (Array.isArray(data?.learnedDialects)) setLearnedDialects(data.learnedDialects);
        if (data?.tracker) {
          setSignalsSnapshot((prev) => (prev ? { ...prev, tracker: data.tracker } : prev));
        }
      }
    } finally {
      setIndexingCorpus(false);
    }
  }, []);

  const handleExportDossier = useCallback(async (mode: "copy-md" | "download-json") => {
    setExportingDossier(true);
    try {
      const res = await fetch("/api/dossier");
      if (!res.ok) return;
      const data = await res.json();
      if (mode === "copy-md" && typeof data.markdown === "string") {
        await navigator.clipboard.writeText(data.markdown);
        setCopiedDossier(true);
        setTimeout(() => setCopiedDossier(false), 2500);
      } else if (mode === "download-json" && data.jsonPayload) {
        const blob = new Blob([JSON.stringify(data.jsonPayload, null, 2)], {
          type: "application/json",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `horus-lens-dossier-${new Date().toISOString().slice(0, 16)}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }
    } finally {
      setExportingDossier(false);
    }
  }, []);

  const toggleLanguage = (code: LanguageCode) => {
    setSelectedLanguages((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code]
    );
  };

  const handleSaveBrief = () => {
    if (!brief) return;
    const updated = [
      brief,
      ...savedBriefs.filter((b) => b.generatedAt !== brief.generatedAt),
    ].slice(0, 10);
    setSavedBriefs(updated);
    localStorage.setItem(SAVED_BRIEFS_KEY, JSON.stringify(updated));
  };

  const handleDeleteSavedBrief = (generatedAt: string) => {
    const updated = savedBriefs.filter((b) => b.generatedAt !== generatedAt);
    setSavedBriefs(updated);
    localStorage.setItem(SAVED_BRIEFS_KEY, JSON.stringify(updated));
  };

  const activeBureauStats = useMemo(() => {
    if (!wireSnapshot) return { ok: 0, total: 0 };
    return {
      ok: wireSnapshot.bureaus.filter((b) => b.status === "ok").length,
      total: wireSnapshot.bureaus.length,
    };
  }, [wireSnapshot]);

  return (
    <div className="min-h-screen bg-[#0B0E14] text-[#E6EDF3] flex flex-col">
      {/* Strictly 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 h-16 px-6 bg-[#0B0E14]/95 backdrop-blur border-b border-[#1E2736] flex items-center justify-between gap-8">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab("brief");
          }}
          className="font-display text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
        >
          Horus Lens
        </a>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          {(
            [
              { id: "brief", label: "Intelligence Brief" },
              { id: "wakes", label: "Wake Telemetry" },
              { id: "matrix", label: "Signal Matrix" },
              { id: "wires", label: "Wire Sources" },
              { id: "ledger", label: "Timeline & Ledger" },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                  active
                    ? "text-slate-100 border-amber-400"
                    : "text-slate-400 border-transparent hover:text-slate-200"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={() => runAnomalyScan(false)}
            disabled={analyzing || wiresLoading}
            className="px-4 py-2 text-xs font-semibold text-[#0B0E14] bg-amber-400 hover:bg-amber-300 disabled:opacity-50 disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {analyzing ? "Synthesizing..." : "Run Anomaly Scan"}
          </button>
        </div>
      </header>

      {/* Mobile Nav Strip */}
      <div className="md:hidden flex items-center gap-2 px-4 py-2 border-b border-[#1E2736] overflow-x-auto bg-[#0F131B]">
        {(
          [
            { id: "brief", label: "Brief" },
            { id: "wakes", label: "Wakes" },
            { id: "matrix", label: "Matrix" },
            { id: "wires", label: "Wires" },
            { id: "ledger", label: "Timeline" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              activeTab === tab.id
                ? "bg-[#1C2432] text-slate-100"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row">
        <aside className="w-full lg:w-[272px] shrink-0 border-b lg:border-b-0 lg:border-r border-[#1E2736] bg-[#0E1219] p-5 space-y-6">
          {/* Focus Lens Selector */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">Analytical Lens</span>
              <span className="font-mono text-[11px] text-slate-500">
                {activeBureauStats.ok}/{activeBureauStats.total} wires
              </span>
            </div>
            <div className="space-y-1">
              {FOCUS_LENS_OPTIONS.map((option) => {
                const selected = focusLens === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setFocusLens(option.id)}
                    className={`w-full text-left px-3 py-2 rounded-md text-xs transition-colors ${
                      selected
                        ? "bg-[#19212E] text-amber-300 font-medium border border-[#2A374C]"
                        : "text-slate-400 hover:text-slate-200 hover:bg-[#141A24] border border-transparent"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Language Bureaus */}
          <div className="space-y-2.5 border-t border-[#1E2736] pt-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">Language Bureaus</span>
              <button
                type="button"
                onClick={() => setSelectedLanguages(ALL_LANGUAGES.map((l) => l.code))}
                className="text-[11px] text-slate-400 hover:text-slate-200"
              >
                Select all
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {ALL_LANGUAGES.map((lang) => {
                const active = selectedLanguages.includes(lang.code);
                return (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => toggleLanguage(lang.code)}
                    className={`flex items-center justify-between px-2.5 py-1.5 rounded text-xs border transition-colors ${
                      active
                        ? "bg-[#17202D] border-[#2C3A50] text-slate-100"
                        : "bg-transparent border-[#1E2736] text-slate-500 hover:text-slate-300"
                    }`}
                  >
                    <span className="truncate">{lang.name}</span>
                    <span className="font-mono text-[11px] text-slate-400 ml-1">
                      {lang.code}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quota, Refresh & Dossier Handoff */}
          <div className="space-y-3 border-t border-[#1E2736] pt-5">
            <span className="text-xs font-semibold text-slate-300 block">
              Budget &amp; Dossier Handoff
            </span>
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={useLiveSearch}
                onChange={(e) => setUseLiveSearch(e.target.checked)}
                className="mt-0.5 rounded border-[#2E3A4D] bg-[#0B0E14] text-amber-400 focus:ring-amber-400"
              />
              <span className="text-xs text-slate-400 leading-relaxed">
                Augment with Google Search grounding (+1 API call). Leave unchecked for 1-call
                synthesis.
              </span>
            </label>
            <button
              type="button"
              onClick={() => {
                fetchWires(true);
                fetchSignals(true);
              }}
              disabled={wiresLoading || signalsLoading}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 bg-[#141A24] hover:bg-[#1A2230] border border-[#232D3F] rounded-md transition-colors disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${wiresLoading || signalsLoading ? "animate-spin" : ""}`}
              />
              <span>Refresh All Feeds (0 AI cost)</span>
            </button>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => handleExportDossier("copy-md")}
                disabled={exportingDossier}
                className="flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-200 bg-[#141A24] hover:bg-[#1A2230] border border-[#232D3F] rounded-md transition-colors disabled:opacity-50"
              >
                {copiedDossier ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedDossier ? "Copied" : "Copy MD"}</span>
              </button>
              <button
                type="button"
                onClick={() => handleExportDossier("download-json")}
                disabled={exportingDossier}
                className="flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-200 bg-[#141A24] hover:bg-[#1A2230] border border-[#232D3F] rounded-md transition-colors disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>JSON</span>
              </button>
            </div>
          </div>

          {/* Saved Briefs */}
          <div className="space-y-2.5 border-t border-[#1E2736] pt-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">
                Archived Briefs ({savedBriefs.length})
              </span>
              <button
                type="button"
                onClick={() => setActiveTab("roadmap")}
                className="text-[11px] text-slate-400 hover:text-amber-300"
              >
                System Blueprint
              </button>
            </div>
            {savedBriefs.length === 0 ? (
              <p className="text-xs text-slate-500 leading-relaxed">
                Save any generated brief to compare omission shifts across days.
              </p>
            ) : (
              <div className="space-y-1.5">
                {savedBriefs.map((item) => (
                  <div
                    key={item.generatedAt}
                    className="flex items-center justify-between gap-2 px-2.5 py-2 rounded bg-[#121822] border border-[#1E2736]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setBrief(item);
                        setActiveTab("brief");
                      }}
                      className="text-left min-w-0 flex-1"
                    >
                      <div className="text-xs text-slate-200 truncate">
                        {item.customQuery ||
                          FOCUS_LENS_OPTIONS.find((f) => f.id === item.focusLens)?.label}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {formatTimestamp(item.generatedAt)}
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label="Delete archived brief"
                      onClick={() => handleDeleteSavedBrief(item.generatedAt)}
                      className="p-1 text-slate-500 hover:text-rose-400 transition-colors shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* Primary Viewport */}
        <main className="flex-1 p-6 lg:p-8 min-w-0 space-y-8">
          {/* Analyst Angle Input Bar */}
          {activeTab !== "roadmap" && activeTab !== "ledger" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAnomalyScan(false);
              }}
              className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center pb-6 border-b border-[#1E2736]"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={customQuery}
                  onChange={(e) => setCustomQuery(e.target.value)}
                  placeholder="Target an angle, corridor, commodity, or entity (e.g. Red Sea cable repairs, BoJ hike, Black Sea grain)..."
                  className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#11161F] border border-[#232D3F] rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                />
              </div>
              <button
                type="submit"
                disabled={analyzing || wiresLoading}
                className="px-4 py-2.5 text-xs font-semibold text-slate-100 bg-[#1B2433] hover:bg-[#232F42] border border-[#2E3C54] rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                {analyzing ? "Inferring..." : "Cross-Check Angle"}
              </button>
              {brief && (
                <button
                  type="button"
                  onClick={() => runAnomalyScan(true)}
                  disabled={analyzing}
                  className="px-3.5 py-2.5 text-xs font-medium text-slate-400 hover:text-slate-200 border border-[#1E2736] rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  Force Fresh Scan
                </button>
              )}
            </form>
          )}

          {wiresError && (
            <div className="p-4 border border-rose-500/40 bg-rose-950/20 rounded-md text-sm text-rose-200">
              {wiresError}
            </div>
          )}

          {analyzeError && (
            <div className="p-4 border border-amber-500/40 bg-amber-950/20 rounded-md text-sm text-amber-200 space-y-1">
              <div className="font-medium">Gemini Synthesis Paused</div>
              <div className="text-xs text-amber-200/80">{analyzeError}</div>
              <div className="text-xs text-slate-300 pt-1">
                Live wires, Wake Telemetry, and Dossier Export remain active at zero model quota.
              </div>
            </div>
          )}

          {/* TAB 1: INTELLIGENCE BRIEF */}
          {activeTab === "brief" && (
            <BriefView
              analyzing={analyzing}
              brief={brief}
              wireSnapshot={wireSnapshot}
              signalsSnapshot={signalsSnapshot}
              selectedLanguageCount={selectedLanguages.length}
              wiresLoading={wiresLoading}
              activeBureauStats={activeBureauStats}
              corpusStats={corpusStats}
              copiedDossier={copiedDossier}
              ledger={ledger}
              precedentMatches={precedentMatches}
              noveltyAlerts={noveltyAlerts}
              macroChains={macroChains}
              onRunAnomalyScan={runAnomalyScan}
              onNavigate={setActiveTab}
              onExportDossier={handleExportDossier}
              onSaveBrief={handleSaveBrief}
            />
          )}


          {/* TAB 2: WAKE TELEMETRY */}
          {activeTab === "wakes" && (
            <WakeTelemetryView
              signals={signalsSnapshot}
              loading={signalsLoading}
              error={signalsError}
              onRefresh={() => fetchSignals(true)}
              onPollTracker={handlePollTracker}
              pollingTracker={pollingTracker}
            />
          )}

          {/* TAB 3: SIGNAL MATRIX */}
          {activeTab === "matrix" && (
            <SignalMatrixView
              brief={brief}
              signalsSnapshot={signalsSnapshot}
              wireSnapshot={wireSnapshot}
              analyzing={analyzing}
              onRunAnomalyScan={runAnomalyScan}
            />
          )}

          {/* TAB 4: WIRE SOURCES */}
          {activeTab === "wires" && (
            <WireFeedView wireSnapshot={wireSnapshot} wiresLoading={wiresLoading} />
          )}

          {/* TAB 5: TIMELINE & LEDGER */}
          {activeTab === "ledger" && (
            <LedgerView
              ledger={ledger}
              timeline={timeline}
              macroChains={
                macroChains.length > 0
                  ? macroChains
                  : signalsSnapshot?.tracker?.macroChains ?? []
              }
              backfill={backfill}
              corpusStats={corpusStats ?? signalsSnapshot?.tracker?.corpusStats ?? null}
              precedentMatches={
                precedentMatches.length > 0
                  ? precedentMatches
                  : signalsSnapshot?.tracker?.precedentMatches ?? []
              }
              noveltyAlerts={
                noveltyAlerts.length > 0
                  ? noveltyAlerts
                  : signalsSnapshot?.tracker?.noveltyAlerts ?? []
              }
              learnedDialects={
                learnedDialects.length > 0
                  ? learnedDialects
                  : signalsSnapshot?.tracker?.learnedDialects ?? []
              }
              sweeping={sweepingLedger}
              backfilling={backfillingHistory}
              indexingCorpus={indexingCorpus}
              onSweep={handleSweepLedger}
              onBackfill={handleBackfillHistory}
              onIndexCorpus={handleIndexCorpus}
              onUpdateStatus={handleUpdatePredictionStatus}
            />
          )}

          {/* SYSTEM BLUEPRINT */}
          {activeTab === "roadmap" && <RoadmapView />}
        </main>
      </div>
    </div>
  );
}
