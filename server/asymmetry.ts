import { normalizeCrossLingualText } from "./history.ts";
import { getSourceWeight } from "./sources.ts";
import type { CrossLingualCluster, LanguageCode, WireSnapshot } from "./types.ts";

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

const NARRATIVE_CLUSTERS: Array<{
  name: string;
  regex: RegExp;
  angleContext: string;
}> = [
  {
    name: "Maritime Chokepoints, Hormuz & Red Sea Freight",
    regex: /hormuz|red sea|suez|bab el-mandeb|tanker|shipping|freight|container|port|maritime|cape|houthi/,
    angleContext: "Shipping diversion & hull/cargo insurance repricing",
  },
  {
    name: "Crude Oil, LNG Flows & Refinery Supply",
    regex: /oil|crude|brent|opec|lng|refinery|pipeline|natural gas|energy|naphtha/,
    angleContext: "Hydrocarbon benchmark & import-cover competition",
  },
  {
    name: "Central Bank Rates, Liquidity & Bond Yields",
    regex: /centralbank|fed|ecb|boj|rate|yield|bond|liquidity|inflation|treasury|sofr|repo/,
    angleContext: "Monetary regime & sovereign funding divergence",
  },
  {
    name: "Yen / Currency Stress & Dollar Carry",
    regex: /yen|jpy|yuan|ruble|dollar|currency|fx|intervention|carry/,
    angleContext: "FX intervention risk & cross-border carry unwind",
  },
  {
    name: "Semiconductors, Export Controls & Tariffs",
    regex: /semiconductor|chip|tariff|customs|export|sanctions|rareearth|quota|trade/,
    angleContext: "Supply-chain licensing & dual-use customs restrictions",
  },
  {
    name: "Corporate 8-K Filings, Debt & Credit Distress",
    regex: /8-k|filing|credit facility|impairment|force majeure|bankruptcy|default|earnings|merger/,
    angleContext: "Balance-sheet strain & legal disclosure clustering",
  },
  {
    name: "Black Sea, Baltic & European Security Posture",
    regex: /black sea|baltic|ukraine|russia|nato|crimea|grain|substation|drone|grid/,
    angleContext: "Hybrid infrastructure pressure & Baltic/Black Sea escalation",
  },
  {
    name: "Taiwan Strait, South China Sea & WestPac",
    regex: /taiwan|south china|philippines|adiz|pla|strait|japanese|indo-pacific|exercise/,
    angleContext: "First Island Chain readiness & commercial air/LNG rerouting",
  },
  {
    name: "Cyber Intrusions, Critical Infra & Zero-Days",
    regex: /cyber|ransomware|breach|malware|zero-day|cve|telecom|router|outage|blackout|cable/,
    angleContext: "Network/OT targeting ahead of formal public attribution",
  },
  {
    name: "Food Security, Grain & Agricultural Trade",
    regex: /grain|wheat|corn|food|fertilizer|harvest|drought|export ban|famine/,
    angleContext: "Caloric & fertilizer bottleneck transmission to CPI",
  },
];

export function buildZeroAiSignalMatrix(wires: WireSnapshot): CrossLingualCluster[] {
  const clusters: Array<CrossLingualCluster & { asymmetryScore: number }> = [];

  const MAX_ITEMS_PER_SOURCE_PER_CLUSTER = 3;

  for (const spec of NARRATIVE_CLUSTERS) {
    const langCounts = new Map<LanguageCode, number>();
    const langWeights = new Map<LanguageCode, number>();
    const sourceItemsInCluster = new Map<string, number>();
    const nonEnSamples: string[] = [];
    const enSamples: string[] = [];

    for (const d of wires.dispatches) {
      const title = d.titleEn?.trim() || d.title;
      const summary = d.summaryEn?.trim() || d.summary;
      const normalized = normalizeCrossLingualText(`${title} ${summary}`).toLowerCase();
      if (!spec.regex.test(normalized)) continue;

      // Cap each source's contribution so one feed cannot flood a cluster.
      const sourceHits = sourceItemsInCluster.get(d.sourceId) ?? 0;
      if (sourceHits >= MAX_ITEMS_PER_SOURCE_PER_CLUSTER) continue;
      sourceItemsInCluster.set(d.sourceId, sourceHits + 1);

      langCounts.set(d.language, (langCounts.get(d.language) ?? 0) + 1);
      langWeights.set(
        d.language,
        (langWeights.get(d.language) ?? 0) + getSourceWeight(d.sourceId)
      );
      if (d.language === "EN") {
        if (enSamples.length < 2) enSamples.push(`${d.sourceName}: ${title.slice(0, 80)}`);
      } else if (nonEnSamples.length < 2) {
        nonEnSamples.push(`[${d.language}] ${d.sourceName}: ${title.slice(0, 75)}`);
      }
    }

    const present = ALL_LANG_CODES.filter((c) => (langCounts.get(c) ?? 0) > 0);
    if (present.length === 0) continue;

    const absent = ALL_LANG_CODES.filter((c) => !present.includes(c));
    const nonEnCount = Number(
      present
        .filter((c) => c !== "EN")
        .reduce((acc, c) => acc + (langWeights.get(c) ?? 0), 0)
        .toFixed(1)
    );
    const enCount = Number((langWeights.get("EN") ?? 0).toFixed(1));

    // Higher asymmetry when non-EN bureaus lead while EN is silent/low, or selective bureau coverage (2..5 langs present)
    const spreadGap = Math.abs(present.length - absent.length);
    const nonEnLeadBonus = enCount === 0 && nonEnCount > 0 ? 40 : nonEnCount > enCount * 1.5 ? 25 : 0;
    const asymmetryScore = absent.length * 10 + nonEnLeadBonus - (spreadGap === ALL_LANG_CODES.length ? 15 : 0);

    const asymmetryLevel: CrossLingualCluster["asymmetryLevel"] =
      (enCount === 0 && nonEnCount >= 2) || (present.length >= 2 && absent.length >= 4)
        ? "High"
        : absent.length >= 2
        ? "Moderate"
        : "Low";

    const framingDelta =
      enCount === 0 && nonEnCount > 0
        ? `Present in ${present.join("/")} (${nonEnCount} weighted non-EN items) while absent from EN bureaus — ${nonEnSamples[0] ?? spec.angleContext}.`
        : absent.length > 0
        ? `${present.length}/${ALL_LANG_CODES.length} bureaus active (${present.join(", ")}); silent in ${absent.join(", ")}. Weighted items: EN ${enCount}${
            nonEnCount > 0 ? `, non-EN ${nonEnCount}` : ""
          }. Lead: ${nonEnSamples[0] ?? enSamples[0] ?? spec.angleContext}`
        : `Broad ${ALL_LANG_CODES.length}-bureau consensus (${enCount} EN vs ${nonEnCount} non-EN weighted items) — monitor ${spec.angleContext}.`;

    clusters.push({
      narrative: spec.name,
      languagesPresent: present,
      languagesAbsent: absent,
      framingDelta,
      asymmetryLevel,
      asymmetryScore,
    });
  }

  return clusters
    .sort((a, b) => b.asymmetryScore - a.asymmetryScore)
    .slice(0, 8)
    .map(({ asymmetryScore: _omit, ...rest }) => rest);
}
