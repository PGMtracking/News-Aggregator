import assert from "node:assert/strict";
import test from "node:test";
import { buildZeroAiSignalMatrix } from "./asymmetry.ts";
import {
  dedupeAndFilterDispatches,
  dedupeTranslatedDispatches,
  normalizeTitle,
  parseFeedXml,
} from "./feeds.ts";
import { inferCorridorFromText, normalizeCrossLingualText } from "./history.ts";
import {
  buildLiveReadings,
  checkWatchIndicator,
  decideLedgerStatus,
  parseIndicatorThreshold,
} from "./ledger.ts";
import type {
  MacroMarketWake,
  NegativeSpaceSnapshot,
  WireDispatch,
  WireSnapshot,
  WireSourceConfig,
} from "./types.ts";

const source: WireSourceConfig = {
  id: "test-feed",
  name: "Test Feed",
  language: "JA",
  languageLabel: "Japanese",
  region: "Japan",
  sector: "News",
  url: "https://example.com/rss",
};

test("parseFeedXml parses RSS items and rejects unsafe links", () => {
  const xml = `<?xml version="1.0"?>
  <rss><channel>
    <item>
      <title>日本銀行は利上げを検討</title>
      <description><![CDATA[<p>日銀は政策金利の引き上げを議論している。</p>]]></description>
      <link>https://example.com/a</link>
      <pubDate>Thu, 18 Dec 2026 08:00:00 GMT</pubDate>
    </item>
    <item>
      <title>Unsafe link item</title>
      <link>javascript:alert(1)</link>
      <pubDate>Thu, 18 Dec 2026 09:00:00 GMT</pubDate>
    </item>
  </channel></rss>`;

  const items = parseFeedXml(xml, source);
  assert.equal(items.length, 2);
  assert.equal(items[0].title, "日本銀行は利上げを検討");
  assert.equal(items[0].summary, "日銀は政策金利の引き上げを議論している。");
  assert.equal(items[0].link, "https://example.com/a");
  assert.equal(items[1].link, source.url);
});

test("parseFeedXml parses Atom entries", () => {
  const xml = `<?xml version="1.0"?>
  <feed xmlns="http://www.w3.org/2005/Atom">
    <entry>
      <title>Atom headline</title>
      <link rel="alternate" href="https://example.com/atom-1" />
      <updated>2026-12-18T07:30:00Z</updated>
      <summary>Atom summary text</summary>
    </entry>
  </feed>`;

  const items = parseFeedXml(xml, source);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, "Atom headline");
  assert.equal(items[0].link, "https://example.com/atom-1");
  assert.equal(items[0].summary, "Atom summary text");
});

test("dedupeAndFilterDispatches drops duplicates and stale items", () => {
  const now = Date.parse("2026-12-18T12:00:00Z");
  const base: Omit<WireDispatch, "id" | "title" | "link" | "publishedAt"> = {
    sourceId: "s",
    sourceName: "Source",
    language: "EN",
    languageLabel: "English",
    region: "Global",
    sector: "News",
    summary: "",
  };
  const items: WireDispatch[] = [
    { ...base, id: "1", title: "Oil prices rise!", link: "https://a.com/1", publishedAt: "2026-12-18T10:00:00Z" },
    { ...base, id: "2", title: "Oil prices rise", link: "https://b.com/2", publishedAt: "2026-12-18T09:00:00Z" },
    { ...base, id: "3", title: "Old story", link: "https://a.com/3", publishedAt: "2026-12-01T10:00:00Z" },
    { ...base, id: "4", title: "Fresh story", link: "https://a.com/4", publishedAt: "2026-12-18T11:00:00Z" },
  ];

  const kept = dedupeAndFilterDispatches(items, 7, now);
  assert.deepEqual(
    kept.map((k) => k.id),
    ["4", "1"]
  );
  assert.equal(normalizeTitle("Oil prices rise!"), "oil prices rise");
});

test("dedupeTranslatedDispatches collapses the same English title across bureaus", () => {
  const base = {
    sourceId: "s",
    sourceName: "Source",
    languageLabel: "Japanese",
    region: "Japan",
    sector: "News" as const,
    summary: "",
    summaryEn: "",
    translated: true,
  };
  const items: WireDispatch[] = [
    {
      ...base,
      id: "ja-1",
      language: "JA",
      title: "日本銀行は利上げを検討",
      titleEn: "Bank of Japan considers rate hike",
      link: "https://ja.example/1",
      publishedAt: "2026-12-18T10:00:00Z",
    },
    {
      ...base,
      id: "ru-1",
      language: "RU",
      title: "Банк Японии рассматривает повышение ставки",
      titleEn: "Bank of Japan considers rate hike!",
      link: "https://ru.example/1",
      publishedAt: "2026-12-18T09:00:00Z",
    },
    {
      ...base,
      id: "de-1",
      language: "DE",
      title: "EZB senkt Zinsen",
      titleEn: "ECB cuts rates",
      link: "https://de.example/1",
      publishedAt: "2026-12-18T08:00:00Z",
    },
  ];
  const kept = dedupeTranslatedDispatches(items);
  assert.deepEqual(
    kept.map((k) => k.id),
    ["ja-1", "de-1"]
  );
});

test("asymmetry caps per-source items and applies source weights", () => {
  const dispatches: WireDispatch[] = Array.from({ length: 10 }, (_, i) => ({
    id: `g-${i}`,
    sourceId: "gcaptain-maritime",
    sourceName: "gCaptain Maritime",
    language: "EN" as const,
    languageLabel: "English",
    region: "Global",
    sector: "Maritime" as const,
    title: `Brent crude tanker shipping update ${i}`,
    titleEn: `Brent crude tanker shipping update ${i}`,
    summary: "",
    summaryEn: "",
    translated: false,
    link: `https://example.com/${i}`,
    publishedAt: "2026-12-18T10:00:00Z",
  }));
  const matrix = buildZeroAiSignalMatrix({
    fetchedAt: "2026-12-18T10:00:00Z",
    cached: false,
    bureaus: [],
    dispatches,
  });
  const oil = matrix.find((m) => m.narrative.includes("Crude Oil"));
  assert.ok(oil, "expected crude oil cluster");
  // 3-item cap x 0.8 sector weight = 2.4 weighted EN items.
  assert.match(oil.framingDelta, /EN 2\.4/);
});

test("corridor inference and cross-lingual normalization", () => {
  assert.equal(inferCorridorFromText("日本銀行は利上げを検討"), "Indo-Pacific / WestPac");
  assert.equal(inferCorridorFromText("Red Sea tanker insurance spikes"), "MENA / Levant / Red Sea");
  assert.match(normalizeCrossLingualText("日本銀行は利上げを検討"), /boj bank japan/);
});

test("parseIndicatorThreshold extracts symbols, operators and thresholds", () => {
  const jpy = parseIndicatorThreshold("USD/JPY < 160.00 (carry break confirmation)");
  assert.deepEqual(jpy, { readingKey: "JPY=X", symbol: "JPY=X", operator: "<", threshold: 160 });

  const y30 = parseIndicatorThreshold("US 30Y > 5.50%");
  assert.deepEqual(y30, { readingKey: "^TYX", symbol: "^TYX", operator: ">", threshold: 5.5 });

  const sec = parseIndicatorThreshold("SEC 8-K stress clauses > 350/7d");
  assert.equal(sec?.readingKey, "SEC-8K");
  assert.equal(sec?.threshold, 350);

  const auction = parseIndicatorThreshold("UST 10Y auction bid-to-cover < 2.3x");
  assert.equal(auction?.readingKey, "UST-AUC");

  const dark = parseIndicatorThreshold("IODA: ≥3 new ASN 100% dark events");
  assert.equal(dark?.readingKey, "IODA-DARK");
  assert.equal(dark?.operator, ">=");

  // Unmapped foreign yields and non-feed indicators must not be mis-mapped to US yields.
  assert.equal(parseIndicatorThreshold("German 10Y Bund > 3.00%"), null);
  assert.equal(parseIndicatorThreshold("HY CDX > 450bps"), null);
});

test("checkWatchIndicator compares live macro values against thresholds", () => {
  const macro: MacroMarketWake[] = [
    {
      id: "macro-jpy",
      symbol: "JPY=X",
      label: "USD / JPY Carry Cross",
      category: "FX & Carry",
      value: 161.63,
      unit: "JPY",
      detail: "+0.4% 1d",
      stressLevel: "High",
      timestamp: "2026-12-18T14:00:00Z",
    },
    {
      id: "macro-tyx",
      symbol: "^TYX",
      label: "US 30Y Treasury Yield",
      category: "Sovereign Rates",
      value: 5.38,
      unit: "%",
      detail: "+0.84σ",
      stressLevel: "High",
      timestamp: "2026-12-18T14:00:00Z",
    },
  ];
  const signals = {
    macroIndicators: macro,
    internetBlackouts: [
      { dropPercent: 100, baselineValue: 20, ripeVerified: { visibilityStatus: "Zero / Dark" } },
      { dropPercent: 95, baselineValue: 50 },
      { dropPercent: 20, baselineValue: 50 },
      // Small-ASN noise: huge drop but tiny baseline, not verified.
      { dropPercent: 100, baselineValue: 2 },
    ],
    airspaceSummary: { totalLaddMasked: 60, totalMilitary: 40 },
    gpsJammingWakes: [{}, {}, {}],
    cyberExploitPulse: { recent10dKevCount: 38 },
  } as unknown as NegativeSpaceSnapshot;

  const readings = buildLiveReadings(signals);
  assert.equal(readings.get("IODA-DARK")?.value, 2);
  assert.equal(readings.get("LADD-SHARE")?.value, 60);
  assert.equal(readings.get("GNSS-NACP0")?.value, 3);
  assert.equal(readings.get("CISA-KEV-DAILY")?.value, 3.8);

  const jpyBelow = checkWatchIndicator("USD/JPY < 160.00", readings);
  assert.equal(jpyBelow.met, false);
  assert.equal(jpyBelow.liveValue, 161.63);

  const y30Above = checkWatchIndicator("US 30Y > 5.50%", readings);
  assert.equal(y30Above.met, false);

  const darkHit = checkWatchIndicator("IODA: >3 new ASN 100% dark events", readings);
  assert.equal(darkHit.met, false);
  const darkHit2 = checkWatchIndicator("IODA: >=2 new ASN 100% dark events", readings);
  assert.equal(darkHit2.met, true);

  const unmapped = checkWatchIndicator("Fed SRF usage > $50B/day", readings);
  assert.equal(unmapped.met, null);
});

test("decideLedgerStatus resolves only at horizon and never overrides manual status", () => {
  // Day 0 with a hit stays Active.
  assert.deepEqual(
    decideLedgerStatus({
      currentStatus: "Active",
      expired: false,
      thresholdTotal: 5,
      thresholdEverHit: 1,
      matchesCount: 2,
      stressedBenchmarkHits: 3,
    }),
    { status: "Active", resolvedNow: false }
  );

  // Expired with at least one threshold hit during the window -> Corroborated.
  assert.deepEqual(
    decideLedgerStatus({
      currentStatus: "Active",
      expired: true,
      thresholdTotal: 5,
      thresholdEverHit: 1,
      matchesCount: 0,
      stressedBenchmarkHits: 0,
    }),
    { status: "Corroborated", resolvedNow: true }
  );

  // Expired with no threshold hit -> Invalidated.
  assert.deepEqual(
    decideLedgerStatus({
      currentStatus: "Active",
      expired: true,
      thresholdTotal: 5,
      thresholdEverHit: 0,
      matchesCount: 4,
      stressedBenchmarkHits: 2,
    }),
    { status: "Invalidated", resolvedNow: true }
  );

  // No measurable thresholds: needs 3+ wire matches and stressed macro evidence.
  assert.equal(
    decideLedgerStatus({
      currentStatus: "Active",
      expired: true,
      thresholdTotal: 0,
      thresholdEverHit: 0,
      matchesCount: 3,
      stressedBenchmarkHits: 1,
    }).status,
    "Corroborated"
  );
  assert.equal(
    decideLedgerStatus({
      currentStatus: "Active",
      expired: true,
      thresholdTotal: 0,
      thresholdEverHit: 0,
      matchesCount: 2,
      stressedBenchmarkHits: 3,
    }).status,
    "Invalidated"
  );

  // Manual status is kept as-is.
  assert.deepEqual(
    decideLedgerStatus({
      currentStatus: "Corroborated",
      expired: true,
      thresholdTotal: 1,
      thresholdEverHit: 0,
      matchesCount: 0,
      stressedBenchmarkHits: 0,
    }),
    { status: "Corroborated", resolvedNow: false }
  );
});

test("asymmetry matrix uses English translations for non-English bureaus", () => {
  const snapshot: WireSnapshot = {
    fetchedAt: "2026-12-18T12:00:00Z",
    cached: false,
    bureaus: [],
    dispatches: [
      {
        id: "ja-1",
        sourceId: "s",
        sourceName: "Nikkei",
        language: "JA",
        languageLabel: "Japanese",
        region: "Japan",
        sector: "News",
        title: "日本銀行は利上げを検討",
        titleEn: "Bank of Japan considers rate hike",
        summary: "",
        summaryEn: "",
        translated: true,
        link: "https://example.com/ja",
        publishedAt: "2026-12-18T10:00:00Z",
      },
      {
        id: "en-1",
        sourceId: "s",
        sourceName: "BBC",
        language: "EN",
        languageLabel: "English",
        region: "UK",
        sector: "News",
        title: "Bank of Japan considers rate hike",
        titleEn: "Bank of Japan considers rate hike",
        summary: "",
        summaryEn: "",
        translated: false,
        link: "https://example.com/en",
        publishedAt: "2026-12-18T10:00:00Z",
      },
    ],
  };

  const matrix = buildZeroAiSignalMatrix(snapshot);
  const rates = matrix.find((m) => m.narrative.includes("Central Bank Rates"));
  assert.ok(rates, "expected central bank cluster");
  assert.ok(rates.languagesPresent.includes("JA"));
  assert.ok(rates.languagesPresent.includes("EN"));
});
