import fs from "fs";
import path from "path";
import { inferCorridorFromText, normalizeCrossLingualText } from "./history.ts";
import type {
  ConvergentAnomaly,
  DomainAxis,
  HistoricalCorpusStats,
  LearnedDialectEntry,
  MacroEscalationChain,
  NegativeSpaceSnapshot,
  NovelAnomalySignal,
  PrecedentAnalogMatch,
  WireSnapshot,
} from "./types.ts";

const DATA_DIR = path.resolve(process.cwd(), "data");
const CORPUS_PATH = path.join(DATA_DIR, "horus-corpus.json");

export interface IndexedHistoricalRecord {
  id: string;
  date: string;
  corridor: string;
  category: string;
  summary: string;
  axes: DomainAxis[];
  keywords: string[];
}

interface HistoricalArchetype {
  id: string;
  title: string;
  window: string;
  corridor: string;
  axes: DomainAxis[];
  keywords: string[];
  relativePoints: string[];
  historicalOutcome: string;
  angleTemplate: string;
}

interface CorpusStore {
  lastIndexedAt: string | null;
  daysIndexed: number;
  records: IndexedHistoricalRecord[];
}

export const HISTORICAL_ARCHETYPES: HistoricalArchetype[] = [
  {
    id: "arch-hormuz-tanker-escalation",
    title: "Strait of Hormuz Tanker Seizure & Insurance Repricing Cascade",
    window: "2019-05 / 2024-04 / 2026 Escalation Cycles",
    corridor: "MENA / Levant / Red Sea",
    axes: ["maritime_chokepoint", "energy_supply", "military_airspace"],
    keywords: [
      "hormuz",
      "tanker",
      "iran",
      "seize",
      "shipping",
      "oil",
      "crude",
      "insurance",
      "refueler",
      "centcom",
    ],
    relativePoints: [
      "Rising tanker harassment / hull strikes before sovereign energy repricing",
      "Concurrent tanker/ISR airspace activity near Persian Gulf & Gulf of Oman",
      "Sharp coverage asymmetry between Arabic/regional press and Western financial desks",
    ],
    historicalOutcome:
      "Within 5-14 days, war-risk marine premiums spiked 4x-10x, VLCC fixtures rerouted or anchored outside the Strait, and crude/naphtha backwardation steepened.",
    angleTemplate:
      "Pre-announcement VLCC charter withdrawals & marine war-risk surcharge repricing before official supply shortfall figures hit wire headlines.",
  },
  {
    id: "arch-red-sea-subsea-diversion",
    title: "Bab el-Mandeb Maritime Exclusion + Dual-Domain Subsea Cable Disruption",
    window: "2023-11 to 2024-03",
    corridor: "MENA / Levant / Red Sea",
    axes: ["maritime_chokepoint", "telecom_bgp", "diplomatic_rupture"],
    keywords: [
      "red sea",
      "bab el-mandeb",
      "houthi",
      "yemen",
      "djibouti",
      "cable",
      "telecom",
      "routing",
      "cape",
      "suez",
      "container",
    ],
    relativePoints: [
      "Vessel attack / SAR operation near Djibouti-Aden chokepoint",
      "Concurrent BGP latency or IODA packet degradation along East-West subsea corridor",
      "Technical salvage/repair notices lagging initial kinetic reporting",
    ],
    historicalOutcome:
      "Container alliances bypassed Suez via Cape of Good Hope (+10-14d transit), spiking European spot freight and delaying telecom repair permits for weeks.",
    angleTemplate:
      "Quiet telecom capacity rerouting via terrestrial Gulf transit + container blank-sailing announcements 7-10 days after initial chokepoint incidents.",
  },
  {
    id: "arch-baltic-seabed-drag",
    title: "Baltic Seabed Infrastructure Severance & Grey-Zone Attribution Vacuum",
    window: "2023-10 / 2024-11",
    corridor: "Europe / Baltic / Black Sea",
    axes: ["telecom_bgp", "energy_supply", "maritime_chokepoint", "military_airspace"],
    keywords: [
      "baltic",
      "cable",
      "pipeline",
      "anchor",
      "finland",
      "sweden",
      "estonia",
      "germany",
      "subsea",
      "sabotage",
      "isr",
    ],
    relativePoints: [
      "Maritime patrol / ISR aircraft holding orbits over narrow sea lanes",
      "Technical telecom or pipeline pressure fault announced as unconfirmed maintenance",
      "Cross-lingual divergence between Nordic/Baltic technical alerts and Russian denials",
    ],
    historicalOutcome:
      "Triggered NATO seabed surveillance surge, commercial vessel detentions weeks later, and quiet domestic grid reserve rebalancing.",
    angleTemplate:
      "Follow-on naval exclusion patrols & sovereign grid backup tenders disguised as routine winter readiness procurement.",
  },
  {
    id: "arch-black-sea-isr-salvo",
    title: "Black Sea Airborne Tanker/ISR Orbit Surge Preceding Port/Grid Strike",
    window: "2023-07 to 2024-08",
    corridor: "Europe / Baltic / Black Sea",
    axes: ["military_airspace", "energy_supply", "maritime_chokepoint", "telecom_bgp"],
    keywords: [
      "black sea",
      "ukraine",
      "russia",
      "crimea",
      "odessa",
      "grain",
      "grid",
      "power",
      "substation",
      "drone",
      "awacs",
    ],
    relativePoints: [
      "Sustained NATO/allied ISR + refueling orbits along Romania/Black Sea littoral",
      "Regional ASN/IODA drops coinciding with energy infrastructure alerts",
      "Divergent casualty/outage reporting between local RU/EN/Baltic dispatches",
    ],
    historicalOutcome:
      "Followed within 48-96 hours by high-voltage substation disruption, emergency electricity import requests, and grain export corridor pauses.",
    angleTemplate:
      "Neighboring EU cross-border power interconnector utilization spikes and silent port demurrage buildup.",
  },
  {
    id: "arch-westpac-adiz-encirclement",
    title: "Taiwan Strait / WestPac Dual-Use Exercise Masking Blockade Rehearsal",
    window: "2022-08 / 2024-05 / 2025-2026",
    corridor: "Indo-Pacific / WestPac",
    axes: ["military_airspace", "maritime_chokepoint", "sanctions_trade", "telecom_bgp"],
    keywords: [
      "taiwan",
      "china",
      "pla",
      "strait",
      "japan",
      "philippines",
      "exercise",
      "sigmet",
      "adiz",
      "semiconductor",
      "lng",
    ],
    relativePoints: [
      "Elevated SIGMET/NOTAM closures or LADD/tanker activity along First Island Chain",
      "Japanese/Chinese local maritime advisories diverging from US headline framing",
      "Sustained non-English Wikipedia readership spikes on chokepoint or missile entities",
    ],
    historicalOutcome:
      "Commercial airlines burned diversion fuel for 4-7 days, Taiwanese LNG buffer drawdowns surfaced in energy bulletins, and Japan accelerated regional logistics stockpiling.",
    angleTemplate:
      "Silent semiconductor fab logistics buffering & Japanese/Taiwanese LNG spot cargo competition.",
  },
  {
    id: "arch-boj-sovereign-fx-leak",
    title: "Central Bank Yield/FX Stress Masked by Technocratic Semantic Shifts",
    window: "2022-12 / 2024-07 / 2025-2026",
    corridor: "Indo-Pacific / WestPac",
    axes: ["central_bank_fx", "sanctions_trade"],
    keywords: [
      "boj",
      "yen",
      "ecb",
      "fed",
      "rate",
      "yield",
      "liquidity",
      "bond",
      "currency",
      "intervention",
      "inflation",
      "bank",
    ],
    relativePoints: [
      "Local-language financial press hinting policy band review before English consensus",
      "ECB / BoJ / central bank press wires shifting liquidity facility phrasing",
      "Elevated speculative FX positioning adjacent to sovereign auction tail warnings",
    ],
    historicalOutcome:
      "Abrupt unscheduled bond-buying or FX intervention within 7-14 days forcing global carry-trade unwinds.",
    angleTemplate:
      "Sudden cross-currency basis swap tightening & EM sovereign debt rollover repricing.",
  },
  {
    id: "arch-telecom-preemptive-blackout",
    title: "Pre-Operation Telecom BGP Withdrawal & IODA Regional Darkening",
    window: "2021-10 Sudan / 2022 Kazakhstan / 2023-2026 Levant",
    corridor: "Global Telecom Routing",
    axes: ["telecom_bgp", "civil_unrest", "diplomatic_rupture"],
    keywords: [
      "internet",
      "blackout",
      "bgp",
      "shutdown",
      "outage",
      "protest",
      "riot",
      "coup",
      "curfew",
      "telecom",
      "bgp",
    ],
    relativePoints: [
      "IODA >50% connectivity drop corroborated by RIPEstat BGP prefix withdrawal",
      "Domestic bureau reporting velocity collapses (Silence Spike) while diaspora/external media report unrest",
      "Non-English Wikipedia surge on political/military succession pages",
    ],
    historicalOutcome:
      "Signal blackouts consistently preceded or masked kinetic security sweeps, leadership decrees, or capital/border freezes within 24-72 hours.",
    angleTemplate:
      "Imminent internal security decree, airport NOTAM closure, or emergency central bank capital control announcement.",
  },
  {
    id: "arch-ghost-fleet-caribbean-sanctions",
    title: "Sanctions Evasion / Dark-Fleet Quarantine & Secondary Enforcement Squeeze",
    window: "2024-2026 Atlantic / Caribbean",
    corridor: "Latin America / Caribbean",
    axes: ["maritime_chokepoint", "sanctions_trade", "energy_supply", "military_airspace"],
    keywords: [
      "venezuela",
      "sanction",
      "tanker",
      "shadow",
      "fleet",
      "caribbean",
      "oil",
      "coast guard",
      "seized",
      "blockade",
    ],
    relativePoints: [
      "Transponder darkening / flag-hopping tanker detentions reported first in Spanish/maritime sector wires",
      "Concurrent US Southern / Caribbean airborne ISR & tanker flights",
      "Quiet refinery heavy-crude feedstock scramble in Gulf Coast or Asian importers",
    ],
    historicalOutcome:
      "Discounted sanctioned crude spreads widened, third-party ship-to-ship transfer hubs shifted offshore, and maritime insurers blacklisted linked registries.",
    angleTemplate:
      "Secondary sanctions enforcement on flag-of-convenience registries & sudden heavy-sour crude substitution bids.",
  },
  {
    id: "arch-cyber-grid-adjacent-disclosure",
    title: "Dual-Use ICS/Telecom Intrusion Buried in Routine Sector Security Advisories",
    window: "2023-2026 Critical Infrastructure",
    corridor: "North America / Sovereign Policy",
    axes: ["cyber_infrastructure", "telecom_bgp", "energy_supply"],
    keywords: [
      "cyber",
      "ransomware",
      "router",
      "substation",
      "port",
      "water",
      "hospital",
      "critical",
      "breach",
      "zero-day",
      "telecom",
    ],
    relativePoints: [
      "Cyber wire flags active exploitation of edge/OT devices alongside localized ISP/ASN anomalies",
      "Sector operators issue vague 'IT outage' or 'scheduled upgrade' notices omitting adversary attribution",
    ],
    historicalOutcome:
      "Mandatory emergency directives issued 7-21 days later once silent dwell time overlapped multiple municipal/port operators.",
    angleTemplate:
      "Clustered municipal utility or port terminal scheduling delays masquerading as software upgrades.",
  },
  {
    id: "arch-mineral-export-admin-choke",
    title: "Dual-Use Mineral / Tech Export Curbs Framed as Customs Compliance Audits",
    window: "2023 Gallium-Germanium / 2024 Antimony / 2025-2026",
    corridor: "Indo-Pacific / WestPac",
    axes: ["sanctions_trade", "cyber_infrastructure", "diplomatic_rupture"],
    keywords: [
      "export",
      "tariff",
      "customs",
      "chip",
      "semiconductor",
      "rare earth",
      "lithium",
      "gallium",
      "license",
      "quota",
      "cobalt",
    ],
    relativePoints: [
      "Asian industrial/customs notices precede Western headline trade retaliation stories",
      "Bilateral tech/diplomatic silence paired with downstream defense/battery supply warnings",
    ],
    historicalOutcome:
      "Spot prices for specialized precursors tripled within 30 days as bonded warehouse drawdowns hit critical thresholds.",
    angleTemplate:
      "Defense/electronics subcontractor force-majeure clauses quietly surfacing in quarterly filings before tariff headlines.",
  },
  {
    id: "arch-gfc-dollar-liquidity",
    title: "Dollar Funding Plumbing Strain, SOFR Dispersion & Repo Cash Squeeze",
    window: "2008 / 2019-09 / 2020-03 Dollar Regimes",
    corridor: "North America / Sovereign Policy",
    axes: ["central_bank_fx", "sanctions_trade"],
    keywords: [
      "sofr",
      "repo",
      "liquidity",
      "treasury",
      "auction",
      "dealer",
      "credit",
      "dollar",
      "vix",
      "fed",
      "funding",
      "default",
    ],
    relativePoints: [
      "Overnight funding rate dispersion widening alongside ON RRP buffer depletion or heavy primary dealer auction absorption",
      "Rising SEC 8-K credit-facility amendments, impairment warnings, and DXY dollar scramble",
    ],
    historicalOutcome:
      "Forced collateral liquidations across crowded carry trades within 5-15 trading days before emergency central-bank liquidity facilities stepped in.",
    angleTemplate:
      "Quiet repo/treasury balance-sheet indigestion forcing sudden emergency swap-line or quantitative liquidity adjustments.",
  },
  {
    id: "arch-yen-carry-violent-unwind",
    title: "Cross-Border Yen Carry-Trade Convergence & Yield Differential Compression",
    window: "1998 LTCM / 2007-08 / 2024-08 Yen Regimes",
    corridor: "Indo-Pacific / WestPac",
    axes: ["central_bank_fx", "energy_supply"],
    keywords: [
      "yen",
      "jpy",
      "boj",
      "carry",
      "yield",
      "vix",
      "nikkei",
      "intervention",
      "bond",
      "treasury",
      "liquidity",
    ],
    relativePoints: [
      "Extreme USD/JPY spot distortion paired with Japanese BoJ hawkish phrasing shifts",
      "Concurrent US 10Y Treasury yield dislocation and VIX regime transition",
    ],
    historicalOutcome:
      "De-grossing cascaded across global tech equities, industrial metals, and emerging-market FX within 72 hours of carry break.",
    angleTemplate:
      "Japanese institutional repatriation from US Treasuries triggering cross-asset margin deleveraging outside normal equity-news cycles.",
  },
  {
    id: "arch-sovereign-yield-inflation-shock",
    title: "Sovereign Debt Issuance Indigestion & Commodity-Driven Rate Re-Anchoring",
    window: "2022 UK Gilt & Energy Shock / 2023 Term-Premium Repricing",
    corridor: "North America / Sovereign Policy",
    axes: ["central_bank_fx", "energy_supply", "maritime_chokepoint"],
    keywords: [
      "yield",
      "treasury",
      "debt",
      "auction",
      "brent",
      "oil",
      "inflation",
      "fiscal",
      "deficit",
      "rate",
      "ecb",
      "fed",
    ],
    relativePoints: [
      "Sovereign auction bid-to-cover softening while energy/freight inputs re-accelerate",
      "10Y-3M curve repricing driven by long-end term premium rather than easing optimism",
    ],
    historicalOutcome:
      "Long-end borrowing costs stayed pinned higher even as real growth slowed, tightening corporate refinancing windows and EM dollar debt.",
    angleTemplate:
      "Fiscal deficit auction indigestion colliding with physical commodity bottlenecks, trapping central banks out of rate cuts.",
  },
  {
    id: "arch-supply-chain-bullwhip-allocation",
    title: "Global Freight Bottleneck, Copper-Energy Divergence & Corporate Force-Majeure Cluster",
    window: "2021-2022 Logistics Bullwhip / 2024 Cape Rerouting",
    corridor: "Global Markets & Supply Chains",
    axes: ["maritime_chokepoint", "energy_supply", "sanctions_trade", "central_bank_fx"],
    keywords: [
      "freight",
      "supply",
      "copper",
      "container",
      "port",
      "force",
      "majeure",
      "customs",
      "manufacturing",
      "8-k",
      "inventory",
    ],
    relativePoints: [
      "Freight/supply-chain wires + SEC 8-K corporate risk disclosures diverging from headline GDP optimism",
      "Dr. Copper vs. Brent crude z-score divergence signaling restocking or industrial stall",
    ],
    historicalOutcome:
      "Spot container/air-cargo surcharges repriced margin expectations 2-4 weeks ahead of quarterly earnings warnings.",
    angleTemplate:
      "Corporate 8-K supply/impairment disclosures clustering before official CPI/PPI goods inflation prints capture the shock.",
  },
];

const AXIS_PATTERNS: Array<{ axis: DomainAxis; regex: RegExp }> = [
  {
    axis: "maritime_chokepoint",
    regex:
      /tanker|ship|vessel|maritime|strait|hormuz|red sea|suez|port|cargo|freight|vlcc|navy|coast guard|sea|fleet|grain corridor|blockade/,
  },
  {
    axis: "military_airspace",
    regex:
      /airstrike|missile|fighter|bomber|drone|airspace|military|troop|army|isr|tanker|refuel|orbit|blip|transponder|awacs|sigmet|notam|strike|war|attack/,
  },
  {
    axis: "telecom_bgp",
    regex:
      /internet|blackout|ioda|bgp|ripe|outage|telecom|cable|subsea|connectivity|network|router|satellite|starlink/,
  },
  {
    axis: "energy_supply",
    regex:
      /oil|crude|gas|lng|refinery|pipeline|grid|power|electricity|substation|opec|fuel|energy|nuclear/,
  },
  {
    axis: "central_bank_fx",
    regex:
      /bank|ecb|boj|fed|rate|inflation|currency|yen|euro|dollar|bond|yield|liquidity|debt|gdp|recession|fx|interest/,
  },
  {
    axis: "cyber_infrastructure",
    regex:
      /cyber|hack|ransomware|malware|breach|vulnerability|zero-day|cve|scada|ics|espionage|ddos/,
  },
  {
    axis: "sanctions_trade",
    regex:
      /sanction|tariff|export|import|embargo|customs|semiconductor|chip|rare earth|mineral|quota|trade war/,
  },
  {
    axis: "diplomatic_rupture",
    regex:
      /ambassador|embassy|treaty|summit|ceasefire|expel|veto|summon|sanction|alliance|nato|unsc/,
  },
  {
    axis: "civil_unrest",
    regex:
      /protest|riot|strike|coup|curfew|unrest|election|martial law|arrest|opposition|shutdown/,
  },
  {
    axis: "seismic_climate",
    regex:
      /earthquake|seismic|tsunami|volcano|wildfire|flood|drought|typhoon|hurricane|storm|eruption/,
  },
];

const STOPWORDS = new Set([
  "about",
  "after",
  "against",
  "among",
  "another",
  "around",
  "because",
  "before",
  "between",
  "could",
  "during",
  "first",
  "former",
  "found",
  "global",
  "government",
  "great",
  "including",
  "international",
  "least",
  "major",
  "million",
  "month",
  "months",
  "national",
  "other",
  "people",
  "percent",
  "president",
  "reports",
  "reported",
  "several",
  "since",
  "state",
  "states",
  "still",
  "their",
  "there",
  "these",
  "third",
  "three",
  "through",
  "today",
  "under",
  "united",
  "using",
  "where",
  "which",
  "while",
  "world",
  "would",
  "years",
]);

export function extractDomainAxes(text: string): DomainAxis[] {
  const lower = normalizeCrossLingualText(text).toLowerCase();
  const axes: DomainAxis[] = [];
  for (const rule of AXIS_PATTERNS) {
    if (rule.regex.test(lower)) axes.push(rule.axis);
  }
  return axes;
}

function extractKeywords(text: string): string[] {
  const raw = normalizeCrossLingualText(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 4 && !STOPWORDS.has(t));
  return Array.from(new Set(raw)).slice(0, 22);
}

function cleanWikitext(line: string): string {
  return line
    .replace(/^\*+\s*/, "")
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/\[(https?:\/\/[^\s\]]+)\s+([^\]]+)\]/g, "$2")
    .replace(/\[(https?:\/\/[^\s\]]+)\]/g, "")
    .replace(/'''?/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function formatWikiPageForDate(dt: Date): { page: string; spaced: string; iso: string } {
  const months = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];
  const y = dt.getUTCFullYear();
  const m = months[dt.getUTCMonth()];
  const d = dt.getUTCDate();
  return {
    page: `Portal:Current_events/${y}_${m}_${d}`,
    spaced: `Portal:Current events/${y} ${m} ${d}`,
    iso: dt.toISOString().slice(0, 10),
  };
}

let corpusStore: CorpusStore = loadCorpusStore();
let corpusIndexingInFlight = false;

function loadCorpusStore(): CorpusStore {
  try {
    if (!fs.existsSync(CORPUS_PATH)) {
      return { lastIndexedAt: null, daysIndexed: 0, records: [] };
    }
    const raw = fs.readFileSync(CORPUS_PATH, "utf-8");
    const parsed = JSON.parse(raw) as Partial<CorpusStore>;
    return {
      lastIndexedAt: parsed.lastIndexedAt ?? null,
      daysIndexed: typeof parsed.daysIndexed === "number" ? parsed.daysIndexed : 0,
      records: Array.isArray(parsed.records) ? parsed.records : [],
    };
  } catch {
    return { lastIndexedAt: null, daysIndexed: 0, records: [] };
  }
}

function saveCorpusStore() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${CORPUS_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(corpusStore), "utf-8");
    fs.renameSync(tmp, CORPUS_PATH);
  } catch (err) {
    console.warn("Failed to persist historical corpus:", err instanceof Error ? err.message : err);
  }
}

async function fetch10YearMacroRegimes(): Promise<IndexedHistoricalRecord[]> {
  const seriesSpecs = [
    {
      symbol: "BZ=F",
      label: "Brent Crude Oil",
      corridor: "MENA / Levant / Red Sea",
      axes: ["energy_supply", "maritime_chokepoint"] as DomainAxis[],
      pctThreshold: 11,
    },
    {
      symbol: "^TNX",
      label: "US 10Y Treasury Yield",
      corridor: "North America / Sovereign Policy",
      axes: ["central_bank_fx"] as DomainAxis[],
      pctThreshold: 9,
    },
    {
      symbol: "JPY=X",
      label: "USD/JPY Carry Cross",
      corridor: "Indo-Pacific / WestPac",
      axes: ["central_bank_fx"] as DomainAxis[],
      pctThreshold: 4.5,
    },
    {
      symbol: "^VIX",
      label: "VIX Volatility Regime",
      corridor: "Global Markets & Supply Chains",
      axes: ["central_bank_fx", "sanctions_trade"] as DomainAxis[],
      pctThreshold: 25,
    },
    {
      symbol: "HG=F",
      label: "Industrial Copper",
      corridor: "Global Markets & Supply Chains",
      axes: ["sanctions_trade", "energy_supply"] as DomainAxis[],
      pctThreshold: 8.5,
    },
  ];

  const out: IndexedHistoricalRecord[] = [];
  await Promise.allSettled(
    seriesSpecs.map(async (spec) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      try {
        const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
          spec.symbol
        )}?range=10y&interval=1mo`;
        const res = await fetch(url, {
          signal: controller.signal,
          headers: { "User-Agent": "HorusLens/1.0 (osint@horuslens.org)" },
        });
        if (!res.ok) return;
        const json = (await res.json()) as {
          chart?: {
            result?: Array<{
              timestamp?: number[];
              indicators?: { quote?: Array<{ close?: Array<number | null> }> };
            }>;
          };
        };
        const r = json.chart?.result?.[0];
        const tsList = r?.timestamp ?? [];
        const closes = r?.indicators?.quote?.[0]?.close ?? [];

        for (let i = 1; i < Math.min(tsList.length, closes.length); i++) {
          const prev = closes[i - 1];
          const cur = closes[i];
          if (typeof prev !== "number" || typeof cur !== "number" || prev <= 0) continue;
          const pct = ((cur - prev) / prev) * 100;
          if (Math.abs(pct) < spec.pctThreshold) continue;
          const iso = new Date(tsList[i] * 1000).toISOString().slice(0, 10);
          const dir = pct >= 0 ? "surge" : "drop";
          const summary = `${spec.label} (${spec.symbol}) monthly ${dir} ${
            pct >= 0 ? "+" : ""
          }${pct.toFixed(1)}% closing ${cur.toFixed(2)} — multi-year macro regime shift.`;
          out.push({
            id: `macro10y-${spec.symbol.replace(/[^a-z0-9]/gi, "")}-${iso}`,
            date: iso,
            corridor: spec.corridor,
            category: "Macro Quantitative Regime",
            summary,
            axes: spec.axes,
            keywords: extractKeywords(summary),
          });
        }
      } finally {
        clearTimeout(timer);
      }
    })
  );

  return out;
}

export async function indexHistoricalCorpus(daysBack = 180): Promise<HistoricalCorpusStats> {
  const clampedDays = Math.min(365, Math.max(30, daysBack));
  if (corpusIndexingInFlight) return getCorpusStats();
  corpusIndexingInFlight = true;

  try {
    const existingDates = new Set(
      corpusStore.records
        .filter((r) => r.category !== "Macro Quantitative Regime")
        .map((r) => r.date)
    );
    const missingEntries: Array<{ page: string; spaced: string; iso: string }> = [];

    for (let i = 1; i <= clampedDays; i++) {
      const info = formatWikiPageForDate(new Date(Date.now() - i * 86400000));
      if (!existingDates.has(info.iso)) {
        missingEntries.push(info);
      }
    }

    const newRecords: IndexedHistoricalRecord[] = [];
    const batchSize = 45;

    for (let start = 0; start < missingEntries.length; start += batchSize) {
      const batch = missingEntries.slice(start, start + batchSize);
      const titleToIso = new Map<string, string>();
      for (const b of batch) {
        titleToIso.set(b.page, b.iso);
        titleToIso.set(b.spaced, b.iso);
      }

      const url = `https://en.wikipedia.org/w/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&format=json&titles=${encodeURIComponent(
        batch.map((b) => b.page).join("|")
      )}`;

      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 12000);
        const res = await fetch(url, {
          signal: controller.signal,
          headers: { "User-Agent": "HorusLens/1.0 (https://github.com/horus-lens)" },
        });
        clearTimeout(timer);
        if (!res.ok) continue;

        const json = (await res.json()) as {
          query?: {
            pages?: Record<
              string,
              {
                title?: string;
                revisions?: Array<{ slots?: { main?: { "*"?: string } } }>;
              }
            >;
          };
        };

        for (const p of Object.values(json.query?.pages ?? {})) {
          const iso = (p.title && titleToIso.get(p.title)) || "";
          const raw = p.revisions?.[0]?.slots?.main?.["*"];
          if (!iso || !raw) continue;

          let currentCat = "General";
          let idx = 0;
          for (const rawLine of raw.split(/\r?\n/)) {
            const catMatch = rawLine.match(/^'''([^']+)'''\s*$/);
            if (catMatch?.[1]) {
              currentCat = catMatch[1].trim();
              continue;
            }
            if (/^\*{2,}\s*/.test(rawLine)) {
              const cleaned = cleanWikitext(rawLine);
              if (cleaned.length < 45) continue;
              if (!cleaned.includes(".") && cleaned.length < 65) continue;
              const corridor = inferCorridorFromText(cleaned);
              const axes = extractDomainAxes(`${currentCat} ${cleaned}`);
              const keywords = extractKeywords(cleaned);

              newRecords.push({
                id: `corp-${iso}-${idx++}`,
                date: iso,
                corridor,
                category: currentCat,
                summary: cleaned.slice(0, 300),
                axes,
                keywords,
              });
            }
          }
        }
      } catch {
        // Continue remaining batches even if one times out
      }

      if (start + batchSize < missingEntries.length) {
        await new Promise((r) => setTimeout(r, 150));
      }
    }

    // Index 10-year monthly macro regime shifts if not yet loaded
    const hasMacroRegimes = corpusStore.records.some(
      (r) => r.category === "Macro Quantitative Regime"
    );
    if (!hasMacroRegimes) {
      const macroRecords = await fetch10YearMacroRegimes().catch(() => []);
      newRecords.push(...macroRecords);
    }

    if (newRecords.length > 0) {
      const seen = new Set(corpusStore.records.map((r) => `${r.date}::${r.summary.slice(0, 80)}`));
      for (const nr of newRecords) {
        const sig = `${nr.date}::${nr.summary.slice(0, 80)}`;
        if (!seen.has(sig)) {
          seen.add(sig);
          corpusStore.records.push(nr);
        }
      }
    }

    corpusStore.records.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    corpusStore.records = corpusStore.records.slice(0, 3600);
    const uniqueDates = new Set(corpusStore.records.map((r) => r.date));
    corpusStore.daysIndexed = uniqueDates.size;
    corpusStore.lastIndexedAt = new Date().toISOString();
    saveCorpusStore();

    return getCorpusStats();
  } finally {
    corpusIndexingInFlight = false;
  }
}

export function getCorpusRecords(): IndexedHistoricalRecord[] {
  return corpusStore.records;
}

export function getCorpusStats(): HistoricalCorpusStats {
  const byCorr = new Map<string, number>();
  let oldest: string | null = null;
  let newest: string | null = null;

  for (const r of corpusStore.records) {
    byCorr.set(r.corridor, (byCorr.get(r.corridor) ?? 0) + 1);
    if (!oldest || r.date < oldest) oldest = r.date;
    if (!newest || r.date > newest) newest = r.date;
  }

  return {
    totalEvents: corpusStore.records.length,
    daysIndexed: corpusStore.daysIndexed,
    oldestDate: oldest,
    newestDate: newest,
    lastIndexedAt: corpusStore.lastIndexedAt,
    archetypesCount: HISTORICAL_ARCHETYPES.length,
    byCorridor: Array.from(byCorr.entries())
      .map(([corridor, count]) => ({ corridor, count }))
      .sort((a, b) => b.count - a.count),
  };
}

function jaccard<T>(a: Set<T>, b: Set<T>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const item of a) {
    if (b.has(item)) inter++;
  }
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

function buildLiveCorridorSignals(params: {
  wires: WireSnapshot;
  signals: NegativeSpaceSnapshot;
  convergent: ConvergentAnomaly[];
  chains: MacroEscalationChain[];
}): {
  globalAxes: Set<DomainAxis>;
  globalKeywords: Set<string>;
  corridorProfiles: Map<
    string,
    { axes: Set<DomainAxis>; keywords: Set<string>; evidence: string[] }
  >;
} {
  const { wires, signals, convergent, chains } = params;
  const globalAxes = new Set<DomainAxis>();
  const globalKeywords = new Set<string>();
  const corridorProfiles = new Map<
    string,
    { axes: Set<DomainAxis>; keywords: Set<string>; evidence: string[] }
  >();

  const touch = (corridor: string, text: string, explicitAxis?: DomainAxis, evidence?: string) => {
    const prof = corridorProfiles.get(corridor) ?? {
      axes: new Set<DomainAxis>(),
      keywords: new Set<string>(),
      evidence: [],
    };
    if (explicitAxis) {
      prof.axes.add(explicitAxis);
      globalAxes.add(explicitAxis);
    }
    for (const ax of extractDomainAxes(text)) {
      prof.axes.add(ax);
      globalAxes.add(ax);
    }
    for (const kw of extractKeywords(text)) {
      prof.keywords.add(kw);
      globalKeywords.add(kw);
    }
    if (evidence && prof.evidence.length < 8 && !prof.evidence.includes(evidence)) {
      prof.evidence.push(evidence);
    }
    corridorProfiles.set(corridor, prof);
  };

  for (const d of wires.dispatches.slice(0, 180)) {
    const txt = `${d.title} ${d.summary}`;
    const corr = inferCorridorFromText(txt);
    let ax: DomainAxis | undefined;
    if (d.sector === "Maritime") ax = "maritime_chokepoint";
    if (d.sector === "Energy") ax = "energy_supply";
    if (d.sector === "CentralBank" || d.sector === "Markets" || d.sector === "Filings") {
      ax = "central_bank_fx";
    }
    if (d.sector === "SupplyChain") ax = "maritime_chokepoint";
    if (d.sector === "Cyber") ax = "cyber_infrastructure";
    touch(corr, txt, ax, `[${d.language}/${d.sector}] ${d.title}`);
  }

  for (const m of signals.macroIndicators ?? []) {
    if (m.stressLevel !== "Info") {
      const targetCorridor =
        m.symbol === "BZ=F"
          ? "MENA / Levant / Red Sea"
          : m.symbol === "JPY=X" || m.symbol === "HG=F"
          ? "Indo-Pacific / WestPac"
          : "North America / Sovereign Policy";
      const ax: DomainAxis = m.symbol === "BZ=F" ? "energy_supply" : "central_bank_fx";
      touch(
        targetCorridor,
        `${m.label} ${m.detail} oil crude yield rate yen bank liquidity`,
        ax,
        `${m.label}: ${m.value} ${m.unit} (${m.detail})`
      );
    }
  }

  for (const t of signals.airspaceSummary.byTheater) {
    if (t.count >= 4 || t.tankers + t.isr > 0) {
      touch(
        t.theater,
        `${t.theater} tanker isr military airspace`,
        "military_airspace",
        `${t.count} military/LADD tracks (${t.tankers} tankers, ${t.isr} ISR)`
      );
    }
  }

  for (const b of signals.internetBlackouts.slice(0, 10)) {
    const isDark = b.ripeVerified?.visibilityStatus === "Zero / Dark";
    touch(
      "Global Telecom Routing",
      `${b.entityName} blackout outage ${isDark ? "bgp dark" : ""}`,
      "telecom_bgp",
      `${b.entityName} -${b.dropPercent}%${isDark ? " (Zero BGP)" : ""}`
    );
  }

  for (const c of convergent) {
    touch(c.corridor, `${c.title} ${c.evidence.join(" ")}`, undefined, c.title);
  }
  for (const ch of chains) {
    touch(ch.corridor, `${ch.title} ${ch.synthesis}`, undefined, ch.title);
  }

  return { globalAxes, globalKeywords, corridorProfiles };
}

export function evaluateLiveAgainstPrecedents(params: {
  wires: WireSnapshot;
  signals: NegativeSpaceSnapshot;
  convergent: ConvergentAnomaly[];
  chains: MacroEscalationChain[];
  learnedDialects: LearnedDialectEntry[];
}): {
  precedentMatches: PrecedentAnalogMatch[];
  noveltyAlerts: NovelAnomalySignal[];
} {
  const { wires, signals, convergent, chains, learnedDialects } = params;
  const { globalAxes, globalKeywords, corridorProfiles } = buildLiveCorridorSignals({
    wires,
    signals,
    convergent,
    chains,
  });

  const matches: PrecedentAnalogMatch[] = [];

  // 1. Score curated multi-domain archetypes against live corridor signatures
  for (const arch of HISTORICAL_ARCHETYPES) {
    const prof = corridorProfiles.get(arch.corridor);
    const axisSet = prof?.axes ?? globalAxes;
    const kwSet = prof?.keywords ?? globalKeywords;

    const archAxes = new Set(arch.axes);
    const archKw = new Set(arch.keywords);

    const axisSim = jaccard(axisSet, archAxes);
    const kwOverlap = arch.keywords.filter((k) => kwSet.has(k) || globalKeywords.has(k));
    const kwSim = kwOverlap.length / Math.max(4, Math.min(archKw.size, 8));
    const corridorBonus = prof ? 0.18 : 0;

    const rawScore = axisSim * 0.55 + Math.min(1, kwSim) * 0.32 + corridorBonus;
    const pct = Math.min(96, Math.round(rawScore * 100));

    if (pct >= 34 && kwOverlap.length >= 2) {
      const missingAxes = arch.axes.filter((a) => !axisSet.has(a));
      const todayEvidence = prof?.evidence.slice(0, 2) ?? [];
      matches.push({
        id: `match-${arch.id}`,
        sourceType: "Archetype",
        historicalTitle: arch.title,
        historicalWindow: arch.window,
        corridor: arch.corridor,
        similarityScore: pct,
        sharedRelativePoints: [
          ...arch.relativePoints.slice(0, 2),
          `Matched tokens: ${kwOverlap.slice(0, 6).join(", ")}`,
        ],
        divergentDeltaToday:
          missingAxes.length > 0
            ? `Missing historical axis [${missingAxes.join(", ")}], while today's live feed adds: ${
                todayEvidence[0] ?? "real-time telemetry asymmetry"
              }`
            : `All core precedent axes active simultaneously (${todayEvidence[0] ?? arch.corridor})`,
        historicalOutcome: arch.historicalOutcome,
        projectedAngleSeed: arch.angleTemplate,
      });
    }
  }

  // 2. Score real 360-day corpus windows clustered by corridor + 14-day period (excluding last 3 days to guarantee true historical comparison)
  const cutoffIso = new Date(Date.now() - 4 * 86400000).toISOString().slice(0, 10);
  const windowBuckets = new Map<
    string,
    {
      corridor: string;
      startDate: string;
      endDate: string;
      axes: Set<DomainAxis>;
      keywords: Set<string>;
      samples: string[];
    }
  >();

  for (const rec of corpusStore.records) {
    if (rec.date >= cutoffIso) continue;
    if (rec.corridor === "Global / Cross-Regional") continue;
    // Bucket by corridor + half-month period (YYYY-MM-A / YYYY-MM-B)
    const day = Number(rec.date.slice(8, 10)) || 1;
    const half = day <= 15 ? "01..15" : "16..31";
    const key = `${rec.corridor}::${rec.date.slice(0, 7)}-${half}`;
    const b = windowBuckets.get(key) ?? {
      corridor: rec.corridor,
      startDate: rec.date,
      endDate: rec.date,
      axes: new Set<DomainAxis>(),
      keywords: new Set<string>(),
      samples: [],
    };
    if (rec.date < b.startDate) b.startDate = rec.date;
    if (rec.date > b.endDate) b.endDate = rec.date;
    for (const ax of rec.axes) b.axes.add(ax);
    for (const kw of rec.keywords) b.keywords.add(kw);
    if (b.samples.length < 3) b.samples.push(`${rec.date}: ${rec.summary}`);
    windowBuckets.set(key, b);
  }

  for (const [key, win] of windowBuckets.entries()) {
    if (win.samples.length < 2) continue;
    const prof = corridorProfiles.get(win.corridor);
    if (!prof) continue;

    const axisSim = jaccard(prof.axes, win.axes);
    const sharedKw = Array.from(prof.keywords).filter((k) => win.keywords.has(k));
    const kwScore = sharedKw.length / Math.max(5, Math.min(prof.keywords.size, 12));
    const pct = Math.min(92, Math.round((axisSim * 0.55 + Math.min(1, kwScore) * 0.45) * 100));

    if (pct >= 38 && sharedKw.length >= 2) {
      matches.push({
        id: `corpwin-${key.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`,
        sourceType: "CorpusWindow",
        historicalTitle: `${win.corridor} Historical Cluster (${win.startDate} to ${win.endDate})`,
        historicalWindow: `${win.startDate} .. ${win.endDate}`,
        corridor: win.corridor,
        similarityScore: pct,
        sharedRelativePoints: [
          `Shared keywords: ${sharedKw.slice(0, 6).join(", ")}`,
          ...win.samples.slice(0, 2),
        ],
        divergentDeltaToday: `Live feeds today show ${prof.evidence[0] ?? "active multi-domain divergence"} against that historical window.`,
        historicalOutcome: win.samples[win.samples.length - 1] ?? win.samples[0],
        projectedAngleSeed: `Cross-check whether today's ${win.corridor} signals repeat the ${win.startDate}..${win.endDate} progression.`,
      });
    }
  }

  matches.sort((a, b) => b.similarityScore - a.similarityScore);

  // Diversify top precedent matches so one noisy corridor does not crowd out all others
  const diversified: PrecedentAnalogMatch[] = [];
  const perCorridorCount = new Map<string, number>();
  // First pass: guarantee best Archetype or CorpusWindow per corridor
  for (const m of matches) {
    if (!perCorridorCount.has(m.corridor)) {
      perCorridorCount.set(m.corridor, 1);
      diversified.push(m);
      if (diversified.length >= 6) break;
    }
  }
  // Second pass: fill up to 6 allowing at most 2 per corridor, prioritizing Archetypes if tied
  for (const m of matches) {
    if (diversified.length >= 6) break;
    if (diversified.some((x) => x.id === m.id)) continue;
    const cnt = perCorridorCount.get(m.corridor) ?? 0;
    if (cnt < 2) {
      perCorridorCount.set(m.corridor, cnt + 1);
      diversified.push(m);
    }
  }

  const topMatches = diversified.sort((a, b) => b.similarityScore - a.similarityScore);

  // 3. Detect Novel Anomalies (high live multi-domain convergence with low precedent/corpus co-occurrence -> Dialect Gap)
  const noveltyAlerts: NovelAnomalySignal[] = [];

  for (const conv of convergent) {
    const prof = corridorProfiles.get(conv.corridor);
    const observedAxes = Array.from(
      prof?.axes ?? extractDomainAxes(`${conv.title} ${conv.evidence.join(" ")}`)
    );

    const bestMatchForCorridor = matches
      .filter((m) => m.corridor === conv.corridor)
      .sort((a, b) => b.similarityScore - a.similarityScore)[0];

    // Check pairwise rare co-occurrence across all pairs in observedAxes
    let minPairCoOccur = Number.MAX_SAFE_INTEGER;
    if (observedAxes.length >= 2) {
      for (let i = 0; i < observedAxes.length; i++) {
        for (let j = i + 1; j < observedAxes.length; j++) {
          let pairCnt = 0;
          const axA = observedAxes[i];
          const axB = observedAxes[j];
          for (const r of corpusStore.records) {
            if (r.axes.includes(axA) && r.axes.includes(axB)) pairCnt++;
          }
          if (pairCnt < minPairCoOccur) minPairCoOccur = pairCnt;
        }
      }
    }
    const coOccurCount = minPairCoOccur === Number.MAX_SAFE_INTEGER ? 0 : minPairCoOccur;

    const bestSim = bestMatchForCorridor?.similarityScore ?? 0;
    const isUncharted =
      (bestSim < 45 && coOccurCount <= 12) ||
      coOccurCount <= 4 ||
      conv.domains.includes("RIPEstat BGP");

    if (isUncharted && observedAxes.length >= 2) {
      const noveltyScore = Math.min(
        96,
        Math.max(48, Math.round(100 - bestSim * 0.55 - Math.min(25, coOccurCount * 4)))
      );

      // Check if learnedDialects already coined an operational term covering 2+ of these axes
      let matchedLearnedDialect: NovelAnomalySignal["matchedLearnedDialect"];
      for (const ld of learnedDialects) {
        const overlap = ld.signatureAxes.filter((ax) => observedAxes.includes(ax));
        if (overlap.length >= 2 || (ld.corridor === conv.corridor && overlap.length >= 1)) {
          matchedLearnedDialect = {
            term: ld.coinedTerm,
            definition: ld.plainDefinition,
            coinedAt: ld.coinedAt,
          };
          break;
        }
      }

      noveltyAlerts.push({
        id: `novel-${conv.id}`,
        title: `Dialect Gap: ${conv.corridor} (${conv.domains.join(" + ")})`,
        corridor: conv.corridor,
        noveltyScore,
        observedAxes,
        rawTelemetrySignature: conv.evidence.slice(0, 4),
        corpusCoOccurrences: coOccurCount,
        vocabularyGapReason:
          `Live coupling of [${conv.domains.join(" + ")}] across domain axes [${observedAxes.join(
            ", "
          )}] has ${coOccurCount} co-occurrences in the ${corpusStore.daysIndexed}-day historical corpus (closest analog similarity: ${bestSim}%). Standard single-beat reporting lacks a unified term for this pattern.`,
        matchedLearnedDialect,
      });
    }
  }

  // Also check standalone extreme BGP + Blip-Off cross-domain gap even if not inside a named corridor
  const darkBgp = signals.internetBlackouts.filter(
    (b) => b.ripeVerified?.visibilityStatus === "Zero / Dark"
  );
  if (darkBgp.length > 0 && signals.tracker && signals.tracker.blipOffEvents.length > 0) {
    const exists = noveltyAlerts.some((n) => n.id === "novel-bgp-blip-coupling");
    if (!exists) {
      noveltyAlerts.push({
        id: "novel-bgp-blip-coupling",
        title: "Dialect Gap: Simultaneous BGP Prefix Withdrawal & High-Altitude Blip-Offs",
        corridor: "Global / Cross-Regional",
        noveltyScore: 84,
        observedAxes: ["telecom_bgp", "military_airspace"],
        rawTelemetrySignature: [
          `${darkBgp.length} ASNs at Zero BGP visibility (${darkBgp[0].entityName})`,
          `${signals.tracker.blipOffEvents.length} military transponder blip-offs above 3,000ft`,
        ],
        corpusCoOccurrences: 0,
        vocabularyGapReason:
          "Co-occurring physical aircraft transponder blackout and internet BGP prefix withdrawal falls outside conventional diplomatic, military, or cyber reporting beats.",
      });
    }
  }

  return {
    precedentMatches: topMatches,
    noveltyAlerts: noveltyAlerts.slice(0, 5),
  };
}
