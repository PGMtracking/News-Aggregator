import { Compass } from "lucide-react";
import {
  ALL_LANGUAGES,
  type IntelligenceBrief,
  type NegativeSpaceSnapshot,
  type WireSnapshot,
} from "../types";

interface SignalMatrixViewProps {
  brief: IntelligenceBrief | null;
  signalsSnapshot: NegativeSpaceSnapshot | null;
  wireSnapshot: WireSnapshot | null;
  analyzing: boolean;
  onRunAnomalyScan: (forceRefresh?: boolean) => void;
}

export function SignalMatrixView({
  brief,
  signalsSnapshot,
  wireSnapshot,
  analyzing,
  onRunAnomalyScan,
}: SignalMatrixViewProps) {
  return (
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
          onClick={() => onRunAnomalyScan(false)}
          disabled={analyzing}
          className="px-3.5 py-2 text-xs font-semibold text-[#0B0E14] bg-amber-400 hover:bg-amber-300 rounded-md self-start sm:self-auto"
        >
          Upgrade Matrix via LLM Scan
        </button>
      )}
    </div>

    {!brief && (!signalsSnapshot?.zeroAiSignalMatrix || signalsSnapshot.zeroAiSignalMatrix.length === 0) ? (
      <div className="p-8 border border-[#1E2736] rounded-lg bg-[#11161F] text-center space-y-3">
        <Compass className="w-6 h-6 text-slate-500 mx-auto" />
        <p className="text-sm text-slate-300">
                              Loading live dispatches or run an Anomaly Scan to populate the coverage
          asymmetry matrix.
        </p>
        <button
          type="button"
          onClick={() => onRunAnomalyScan(false)}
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
                                  {wireSnapshot?.dispatches.length ?? 0} live dispatches across all language
                      bureaus without LLM quota)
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
  );
}
