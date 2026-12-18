import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Bookmark,
  Check,
  Compass,
  Copy,
  Download,
  ExternalLink,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import { LedgerView } from "./components/LedgerView";
import { RoadmapView } from "./components/RoadmapView";
import { WakeTelemetryView } from "./components/WakeTelemetryView";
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
  type WireSector,
  type WireSnapshot,
} from "./types";

type ActiveTab = "brief" | "wakes" | "matrix" | "wires" | "ledger" | "roadmap";

const SAVED_BRIEFS_KEY = "horus_lens_saved_briefs_v1";

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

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
  const [wireFilterLang, setWireFilterLang] = useState<LanguageCode | "ALL">("ALL");
  const [wireFilterSector, setWireFilterSector] = useState<WireSector | "ALL">("ALL");
  const [wireSearchText, setWireSearchText] = useState("");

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

  const filteredWires = useMemo(() => {
    if (!wireSnapshot) return [];
    const q = wireSearchText.trim().toLowerCase();
    return wireSnapshot.dispatches.filter((item) => {
      if (wireFilterLang !== "ALL" && item.language !== wireFilterLang) return false;
      if (wireFilterSector !== "ALL" && item.sector !== wireFilterSector) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.titleEn ?? "").toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        (item.summaryEn ?? "").toLowerCase().includes(q) ||
        item.sourceName.toLowerCase().includes(q) ||
        item.region.toLowerCase().includes(q)
      );
    });
  }, [wireFilterLang, wireFilterSector, wireSearchText, wireSnapshot]);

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
                      live airspace/blackout wakes across {selectedLanguages.length} language bureaus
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
                      &amp; macro capital-flow sensors are streaming at zero Gemini quota cost.
                      Trigger <span className="text-amber-300 font-medium">Run Anomaly Scan</span>{" "}
                      to synthesize omissions and log new forward trajectories into the Watch Ledger.
                    </p>
                    <div className="pt-2 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => runAnomalyScan(false)}
                        disabled={wiresLoading}
                        className="px-4 py-2 text-xs font-semibold text-[#0B0E14] bg-amber-400 hover:bg-amber-300 rounded-md transition-colors disabled:opacity-50"
                      >
                        Run Anomaly Scan
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab("wakes")}
                        className="px-4 py-2 text-xs font-medium text-slate-200 border border-[#2A374C] hover:bg-[#171E2B] rounded-md transition-colors"
                      >
                        Open Live Wake Telemetry
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab("ledger")}
                        className="px-4 py-2 text-xs font-medium text-slate-200 border border-[#2A374C] hover:bg-[#171E2B] rounded-md transition-colors"
                      >
                        Precedents &amp; Corpus ({corpusStats?.totalEvents ?? signalsSnapshot?.tracker?.corpusStats?.totalEvents ?? 0})
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportDossier("copy-md")}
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
                          onClick={() => setActiveTab("wakes")}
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
                          onClick={() => setActiveTab("ledger")}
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
                          onClick={() => setActiveTab("ledger")}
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
                            onClick={() => setActiveTab("wakes")}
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
                            onClick={() => setActiveTab("wakes")}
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
                            onClick={() => setActiveTab("wakes")}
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
                          onClick={() => setActiveTab("wires")}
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
                          onClick={handleSaveBrief}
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
                        onClick={() => setActiveTab("ledger")}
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
                          onClick={() => setActiveTab("ledger")}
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
            <div className="space-y-6 max-w-6xl">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div className="space-y-1">
                  <h1 className="text-xl font-semibold text-slate-100">
                    Cross-Lingual Coverage Asymmetry Matrix
                  </h1>
                  <p className="text-xs text-slate-400">
                    Compare which language bureaus are amplifying a narrative versus where it is
                    absent.
                  </p>
                </div>
                {!brief && (signalsSnapshot?.zeroAiSignalMatrix?.length ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => runAnomalyScan(false)}
                    disabled={analyzing}
                    className="px-3.5 py-2 text-xs font-semibold text-[#0B0E14] bg-amber-400 hover:bg-amber-300 rounded-md self-start sm:self-auto"
                  >
                    Upgrade Matrix via Gemini Scan
                  </button>
                )}
              </div>

              {!brief && (!signalsSnapshot?.zeroAiSignalMatrix || signalsSnapshot.zeroAiSignalMatrix.length === 0) ? (
                <div className="p-8 border border-[#1E2736] rounded-lg bg-[#11161F] text-center space-y-3">
                  <Compass className="w-6 h-6 text-slate-500 mx-auto" />
                  <p className="text-sm text-slate-300">
                    Loading live 8-bureau dispatches or run an Anomaly Scan to populate the coverage
                    asymmetry matrix.
                  </p>
                  <button
                    type="button"
                    onClick={() => runAnomalyScan(false)}
                    disabled={analyzing}
                    className="px-4 py-2 text-xs font-semibold text-[#0B0E14] bg-amber-400 hover:bg-amber-300 rounded-md"
                  >
                    Run Anomaly Scan
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {!brief && (
                    <div className="px-4 py-2.5 border border-[#1E2736] rounded-md bg-[#11161F] font-mono text-[11px] text-amber-300">
                      Zero-AI Deterministic Cross-Lingual Matrix active (scoring{" "}
                      {wireSnapshot?.dispatches.length ?? 0} live dispatches across 8 bureaus without
                      Gemini quota)
                    </div>
                  )}
                  <div className="overflow-x-auto border border-[#1E2736] rounded-lg bg-[#11161F]">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#1E2736] text-xs font-semibold text-slate-400">
                          <th className="py-3 px-4">Narrative Cluster</th>
                          {ALL_LANGUAGES.map((l) => (
                            <th key={l.code} className="py-3 px-2.5 text-center font-mono">
                              {l.code}
                            </th>
                          ))}
                          <th className="py-3 px-4">Asymmetry</th>
                          <th className="py-3 px-4">Framing Delta</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1E2736] text-xs">
                        {(brief ? brief.signalMatrix : signalsSnapshot?.zeroAiSignalMatrix ?? []).map(
                          (row, idx) => (
                            <tr key={`${row.narrative}-${idx}`} className="hover:bg-[#151C28]">
                              <td className="py-3.5 px-4 font-medium text-slate-200 min-w-[220px]">
                                {row.narrative}
                              </td>
                              {ALL_LANGUAGES.map((l) => {
                                const present = row.languagesPresent.includes(l.code);
                                const absent = row.languagesAbsent.includes(l.code);
                                return (
                                  <td
                                    key={l.code}
                                    className="py-3.5 px-2.5 text-center font-mono text-[11px]"
                                  >
                                    {present ? (
                                      <span className="text-amber-300">REP</span>
                                    ) : absent ? (
                                      <span className="text-slate-600">SIL</span>
                                    ) : (
                                      <span className="text-slate-600">-</span>
                                    )}
                                  </td>
                                );
                              })}
                              <td className="py-3.5 px-4 font-mono whitespace-nowrap">
                                <span
                                  className={
                                    row.asymmetryLevel === "High"
                                      ? "text-amber-400"
                                      : row.asymmetryLevel === "Moderate"
                                      ? "text-sky-300"
                                      : "text-slate-400"
                                  }
                                >
                                  {row.asymmetryLevel}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 text-slate-300 min-w-[260px] leading-relaxed">
                                {row.framingDelta}
                              </td>
                            </tr>
                          )
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: WIRE SOURCES */}
          {activeTab === "wires" && (
            <div className="space-y-6 max-w-6xl">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-1">
                  <h1 className="text-xl font-semibold text-slate-100">
                    Multilingual &amp; Sector Wire Feed
                  </h1>
                  <p className="font-mono text-xs text-slate-400">
                    {wireSnapshot
                      ? `Fetched ${formatTimestamp(wireSnapshot.fetchedAt)} · ${
                          wireSnapshot.dispatches.length
                        } live dispatches · non-English items translated to English`
                      : "Loading bureaus..."}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={wireSearchText}
                    onChange={(e) => setWireSearchText(e.target.value)}
                    placeholder="Filter headlines..."
                    className="px-3 py-1.5 text-xs bg-[#11161F] border border-[#232D3F] rounded-md text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                  />
                  <select
                    value={wireFilterSector}
                    onChange={(e) => setWireFilterSector(e.target.value as WireSector | "ALL")}
                    className="px-3 py-1.5 text-xs bg-[#11161F] border border-[#232D3F] rounded-md text-slate-200 focus:outline-none focus:border-amber-400"
                  >
                    <option value="ALL">All Sectors</option>
                    <option value="Markets">Markets &amp; Capital</option>
                    <option value="Filings">SEC 8-K Filings</option>
                    <option value="SupplyChain">Supply Chain &amp; Freight</option>
                    <option value="CentralBank">Central Banks</option>
                    <option value="Energy">Energy</option>
                    <option value="Maritime">Maritime</option>
                    <option value="Cyber">Cyber</option>
                    <option value="News">General News</option>
                  </select>
                  <select
                    value={wireFilterLang}
                    onChange={(e) => setWireFilterLang(e.target.value as LanguageCode | "ALL")}
                    className="px-3 py-1.5 text-xs bg-[#11161F] border border-[#232D3F] rounded-md text-slate-200 focus:outline-none focus:border-amber-400"
                  >
                    <option value="ALL">All Languages</option>
                    {ALL_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.name} ({l.code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {wireSnapshot && (
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2.5">
                  {wireSnapshot.bureaus.map((b) => (
                    <div
                      key={b.sourceId}
                      className="px-3 py-2 border border-[#1E2736] rounded bg-[#11161F]"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-medium text-slate-200 truncate">
                          {b.sourceName}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">{b.language}</span>
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                        {b.sector} · {b.status === "ok" ? `${b.itemCount} items` : b.error || "Err"}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="overflow-x-auto border border-[#1E2736] rounded-lg bg-[#11161F]">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#1E2736] text-xs font-semibold text-slate-400">
                      <th className="py-3 px-4">Lang</th>
                      <th className="py-3 px-4">Sector</th>
                      <th className="py-3 px-4">Bureau</th>
                      <th className="py-3 px-4">Dispatch</th>
                      <th className="py-3 px-4 text-right">Published</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E2736] text-xs">
                    {wiresLoading ? (
                      <tr>
                        <td colSpan={5} className="py-8 px-4 text-center text-slate-500">
                          Fetching live RSS/Atom feeds across 37 bureaus...
                        </td>
                      </tr>
                    ) : filteredWires.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 px-4 text-center text-slate-500">
                          No wire items match the current filter.
                        </td>
                      </tr>
                    ) : (
                      filteredWires.map((item) => (
                        <tr key={item.id} className="hover:bg-[#151C28]">
                          <td className="py-3 px-4 font-mono text-amber-300 whitespace-nowrap">
                            {item.language}
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-400 whitespace-nowrap">
                            {item.sector}
                          </td>
                          <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                            {item.sourceName}
                          </td>
                          <td className="py-3 px-4">
                            <a
                              href={item.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-slate-100 hover:text-amber-300 transition-colors font-medium"
                            >
                              {item.titleEn || item.title}
                            </a>
                            {item.translated && item.titleEn && item.titleEn !== item.title && (
                              <p className="text-slate-500 mt-0.5 leading-snug">
                                Original ({item.language}): {item.title}
                              </p>
                            )}
                            {(item.summaryEn || item.summary) && (
                              <p className="text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                                {item.summaryEn || item.summary}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-500 text-right whitespace-nowrap">
                            {formatTimestamp(item.publishedAt)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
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
