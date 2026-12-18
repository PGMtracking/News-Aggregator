import type {
  LedgerIndicatorCheck,
  MacroMarketWake,
  NegativeSpaceSnapshot,
} from "./types.ts";

type Operator = ">" | ">=" | "<" | "<=";

interface LiveReading {
  value: number;
  label: string;
  unit: string;
}

interface ParsedThreshold {
  readingKey: string;
  symbol: string;
  operator: Operator;
  threshold: number;
}

const SYMBOL_ALIASES: Array<{ key: string; symbol: string; re: RegExp }> = [
  // Specific composite / derived readings first so generic tokens (10Y, 30Y) do not steal them.
  { key: "10Y-3M", symbol: "10Y-3M", re: /10y\s*[-–]\s*3m|curve spread|yield curve spread/i },
  { key: "UST-AUC", symbol: "UST-AUC", re: /bid[- ]to[- ]cover|treasury auction|ust auction|\bbtc\b|auction tail/i },
  { key: "IODA-DARK", symbol: "IODA-DARK", re: /\basn\b|ioda|bgp.*(dark|withdraw)|dark.*(asn|bgp|network)/i },
  { key: "LADD-SHARE", symbol: "LADD-SHARE", re: /\bladd\b/i },
  { key: "GNSS-NACP0", symbol: "GNSS-NACP0", re: /nacp|gps jam|gnss|electronic warfare/i },
  { key: "CISA-KEV-DAILY", symbol: "CISA-KEV-DAILY", re: /cisa kev|kev.*(day|exploit|rate)/i },
  { key: "JPY=X", symbol: "JPY=X", re: /usd\s*\/?\s*jpy|yen carry|\byen\b|\bjpy\b/i },
  { key: "^TYX", symbol: "^TYX", re: /30[-\s]?y\b|30[-\s]?year|30y (treasury|ust)/i },
  { key: "^TNX", symbol: "^TNX", re: /10[-\s]?y\b|10[-\s]?year|10y (treasury|ust)/i },
  { key: "^IRX", symbol: "^IRX", re: /13[-\s]?week|3[-\s]?month t-bill|3m t-bill|t-bill/i },
  { key: "DX-Y.NYB", symbol: "DX-Y.NYB", re: /\bdxy\b|dollar index|us dollar index/i },
  { key: "EUR/USD", symbol: "EUR/USD", re: /eur\s*\/\s*usd|eurusd/i },
  { key: "BZ=F", symbol: "BZ=F", re: /brent|crude|\boil\b/i },
  { key: "NG=F", symbol: "NG=F", re: /natural gas|henry hub|\blng\b/i },
  { key: "ZW=F", symbol: "ZW=F", re: /wheat/i },
  { key: "BDRY", symbol: "BDRY", re: /baltic dry|\bbdry\b/i },
  { key: "GC=F", symbol: "GC=F", re: /\bgold\b/i },
  { key: "^VIX", symbol: "^VIX", re: /\bvix\b/i },
  { key: "SOFR", symbol: "SOFR", re: /\bsofr\b/i },
  { key: "ON-RRP", symbol: "ON-RRP", re: /on-rrp|reverse repo|\brrp\b/i },
  { key: "US-DEBT", symbol: "US-DEBT", re: /us (gross )?(public )?debt|national debt|public debt/i },
  { key: "SEC-8K", symbol: "SEC-8K", re: /8-k|stress clause|sec filing/i },
];

const THRESHOLD_RE =
  /(<=|>=|≤|≥|<|>|above|below|over|under|exceeds?|more than|less than)\s*\$?([0-9]+(?:\.[0-9]+)?)/i;

function normalizeOperator(raw: string): Operator {
  const s = raw.toLowerCase();
  if (s === "≤" || s === "<=") return "<=";
  if (s === "≥" || s === ">=") return ">=";
  if (s === "<" || s === "below" || s === "under" || s === "less than") return "<";
  if (s === ">") return ">";
  return ">"; // above, over, exceeds, more than
}

function matches(
  value: number,
  operator: Operator,
  threshold: number
): boolean {
  switch (operator) {
    case ">":
      return value > threshold;
    case ">=":
      return value >= threshold;
    case "<":
      return value < threshold;
    case "<=":
      return value <= threshold;
  }
}

export function buildLiveReadings(signals: NegativeSpaceSnapshot): Map<string, LiveReading> {
  const readings = new Map<string, LiveReading>();
  for (const m of signals.macroIndicators ?? []) {
    readings.set(m.symbol, {
      value: m.value,
      label: m.label,
      unit: m.unit,
    });
  }

  // Derived telemetry readings mapped from the wake snapshot.
  // Small ASNs with tiny baselines often show 100% IODA drops as measurement noise.
  const darkAsns = signals.internetBlackouts.filter(
    (b) =>
      b.ripeVerified?.visibilityStatus === "Zero / Dark" ||
      (b.dropPercent >= 90 && (b.baselineValue ?? 0) >= 10)
  ).length;
  readings.set("IODA-DARK", {
    value: darkAsns,
    label: "IODA/BGP networks >=90% dark (last 24h alert window)",
    unit: "ASNs",
  });

  const totalMasked = signals.airspaceSummary.totalLaddMasked;
  const totalMil = signals.airspaceSummary.totalMilitary;
  const laddDenom = totalMasked + totalMil;
  readings.set("LADD-SHARE", {
    value: laddDenom > 0 ? Number(((totalMasked / laddDenom) * 100).toFixed(1)) : 0,
    label: "LADD privacy-masked share of tracked airspace",
    unit: "%",
  });

  readings.set("GNSS-NACP0", {
    value: signals.gpsJammingWakes?.length ?? 0,
    label: "GNSS accuracy-degraded airborne tracks (NACp 1-5 or GPS lock loss)",
    unit: "tracks",
  });

  const kev10d = signals.cyberExploitPulse?.recent10dKevCount ?? 0;
  readings.set("CISA-KEV-DAILY", {
    value: Number((kev10d / 10).toFixed(2)),
    label: "CISA KEV additions per day (10-day window)",
    unit: "/day",
  });

  return readings;
}

/**
 * Parse a watch indicator such as "USD/JPY < 160.00" or "SEC 8-K stress clauses > 350/7d"
 * into a live reading key, operator and numeric threshold. Returns null when no mapping
 * exists or no numeric threshold is present.
 */
export function parseIndicatorThreshold(indicator: string): ParsedThreshold | null {
  const text = indicator.trim();
  if (!text) return null;

  // Foreign yields/premia that we do not have live feeds for: do not mis-map to US yields.
  if (/\bbund\b|\bgilt\b|\bjgb\b|euro.*yield|german\s+10/i.test(text)) return null;

  const m = text.match(THRESHOLD_RE);
  if (!m) return null;
  const threshold = Number(m[2]);
  if (!Number.isFinite(threshold)) return null;

  for (const alias of SYMBOL_ALIASES) {
    if (alias.re.test(text)) {
      return {
        readingKey: alias.key,
        symbol: alias.symbol,
        operator: normalizeOperator(m[1]),
        threshold,
      };
    }
  }
  return null;
}

export function checkWatchIndicator(
  indicator: string,
  readings: Map<string, LiveReading>
): LedgerIndicatorCheck {
  const parsed = parseIndicatorThreshold(indicator);
  if (!parsed) {
    return {
      indicator,
      met: null,
      note: "No numeric threshold or no matching live feed.",
    };
  }

  const live = readings.get(parsed.readingKey);
  if (!live) {
    return {
      indicator,
      symbol: parsed.symbol,
      operator: parsed.operator,
      threshold: parsed.threshold,
      met: null,
      note: "Live feed for this benchmark is unavailable right now.",
    };
  }

  const met = matches(live.value, parsed.operator, parsed.threshold);
  return {
    indicator,
    symbol: parsed.symbol,
    operator: parsed.operator,
    threshold: parsed.threshold,
    liveValue: live.value,
    liveLabel: `${live.label} (${live.unit})`,
    met,
    note: `${live.label}: ${live.value} ${live.unit} ${met ? "meets" : "does not meet"} ${parsed.operator} ${parsed.threshold}.`,
  };
}

export function evaluateWatchIndicators(
  watchIndicators: string[],
  signals: NegativeSpaceSnapshot
): LedgerIndicatorCheck[] {
  const readings = buildLiveReadings(signals);
  return watchIndicators.map((wi) => checkWatchIndicator(wi, readings));
}

export interface LedgerVerdictInput {
  currentStatus: "Active" | "Corroborated" | "Invalidated";
  expired: boolean;
  thresholdTotal: number;
  thresholdEverHit: number;
  matchesCount: number;
  stressedBenchmarkHits: number;
}

/**
 * Decide whether a prediction is resolved. Active entries stay Active until the horizon
 * ends, then resolve to Corroborated or Invalidated based on threshold hits recorded
 * during the window (or wire/macro evidence for entries without measurable thresholds).
 * Manual statuses are never overwritten.
 */
export function decideLedgerStatus(
  input: LedgerVerdictInput
): { status: "Active" | "Corroborated" | "Invalidated"; resolvedNow: boolean } {
  if (input.currentStatus !== "Active") {
    return { status: input.currentStatus, resolvedNow: false };
  }
  if (!input.expired) {
    return { status: "Active", resolvedNow: false };
  }

  let corroborated: boolean;
  if (input.thresholdTotal > 0) {
    corroborated = input.thresholdEverHit >= 1;
  } else {
    corroborated = input.matchesCount >= 3 && input.stressedBenchmarkHits >= 1;
  }
  return {
    status: corroborated ? "Corroborated" : "Invalidated",
    resolvedNow: true,
  };
}

export type { MacroMarketWake };
