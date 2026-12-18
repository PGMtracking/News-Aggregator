import { useMemo, useState } from "react";
import {
  ALL_LANGUAGES,
  type LanguageCode,
  type WireSector,
  type WireSnapshot,
} from "../types";
import { formatTimestamp } from "../format";

interface WireFeedViewProps {
  wireSnapshot: WireSnapshot | null;
  wiresLoading: boolean;
}

export function WireFeedView({ wireSnapshot, wiresLoading }: WireFeedViewProps) {
  const [wireFilterLang, setWireFilterLang] = useState<LanguageCode | "ALL">("ALL");
  const [wireFilterSector, setWireFilterSector] = useState<WireSector | "ALL">("ALL");
  const [wireSearchText, setWireSearchText] = useState("");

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

  return (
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
                    <option value="Health">Health &amp; Outbreaks</option>
                    <option value="Agriculture">Agriculture &amp; Food</option>
                    <option value="Sanctions">Sanctions &amp; Export Controls</option>
                    <option value="Hazards">Hazards &amp; Disasters</option>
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
                                          Fetching live RSS/Atom feeds across all language and sector bureaus...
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
  );
}
