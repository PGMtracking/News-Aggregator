import { XMLParser } from "fast-xml-parser";
import { translateWikiPreTremors } from "./translate.ts";
import type {
  AircraftMissionClass,
  AircraftWakeTrack,
  CyberExploitPulse,
  GeophysicalWake,
  GlobalEventWake,
  GpsJammingWake,
  InternetBlackoutWake,
  LanguageCode,
  LiquidityPlumbingSnapshot,
  MacroLeadLagCorrelation,
  MacroMarketWake,
  MacroReturnCone,
  MaritimeChokepointWake,
  NegativeSpaceSnapshot,
  SecCorporatePulse,
  SignalFeedStatus,
  WikiPreTremor,
} from "./types.ts";

const SIGNALS_CACHE_TTL_MS = 4 * 60 * 1000;
const FETCH_TIMEOUT_MS = 7000;
const KEV_CACHE_TTL_MS = 30 * 60 * 1000;
const CONE_CACHE_TTL_MS = 60 * 60 * 1000;

let cachedSignals: { expiresAt: number; data: NegativeSpaceSnapshot } | null = null;
let cachedKevCatalog: {
  expiresAt: number;
  vulnerabilities: Array<{
    cveID?: string;
    vendorProject?: string;
    product?: string;
    dateAdded?: string;
    knownRansomwareCampaignUse?: string;
  }>;
} | null = null;
const cachedMonthly10y = new Map<
  string,
  { expiresAt: number; points: Array<{ date: string; close: number }> }
>();

function classifyAircraftMission(
  typeCode: string,
  callsign: string,
  isLadd: boolean
): AircraftMissionClass {
  const t = typeCode.toUpperCase();
  const c = callsign.toUpperCase();

  if (
    t.startsWith("KC") ||
    t === "K35R" ||
    t === "K35E" ||
    (t === "A332" && (c.includes("MMF") || c.includes("RRR") || c.includes("QID"))) ||
    c.startsWith("GOLD") ||
    c.startsWith("BLUE") ||
    c.startsWith("LAGR") ||
    c.startsWith("NCHO") ||
    c.startsWith("QID") ||
    c.startsWith("SHELL") ||
    c.startsWith("TEAL")
  ) {
    return "Tanker / Refueling";
  }

  if (
    t.startsWith("RC135") ||
    t.startsWith("R135") ||
    t.startsWith("E3") ||
    t.startsWith("E8") ||
    t.startsWith("E2") ||
    t.startsWith("P8") ||
    t.startsWith("P3") ||
    t === "RQ4" ||
    t === "MQ9" ||
    t === "U2" ||
    t === "EP3" ||
    (t === "B350" && (c.startsWith("LION") || !c.startsWith("N"))) ||
    c.startsWith("FORTE") ||
    c.startsWith("HOMER") ||
    c.startsWith("JAKE") ||
    c.startsWith("REDEYE") ||
    c.startsWith("BLKCAT")
  ) {
    return "ISR / Recon / AWACS";
  }

  if (
    t === "C17" ||
    t === "C5M" ||
    t === "C5" ||
    t === "C130" ||
    t === "C30J" ||
    t === "A400" ||
    t === "IL76" ||
    t === "A124" ||
    t === "K35T" ||
    c.startsWith("RCH") ||
    c.startsWith("CMB") ||
    c.startsWith("CFC") ||
    c.startsWith("ASY")
  ) {
    return "Heavy Airlift";
  }

  if (
    t === "C37" ||
    t === "C40" ||
    t === "C32" ||
    t === "VC25" ||
    t === "GLF5" ||
    t === "G550" ||
    c.startsWith("SAM") ||
    c.startsWith("EXEC") ||
    c.startsWith("AF1") ||
    c.startsWith("AF2") ||
    c.startsWith("SPAR")
  ) {
    return "Executive / Command";
  }

  if (isLadd) return "LADD Masked";
  return "Other Military";
}

function classifyTheater(lat: number, lon: number): string {
  if (lat >= 24 && lat <= 60 && lon >= -135 && lon <= -55) return "North America";
  if (lat >= 34 && lat <= 72 && lon > -15 && lon <= 45) return "Europe / Baltic / Black Sea";
  if (lat >= 12 && lat < 38 && lon > 25 && lon <= 65) return "MENA / Levant / Red Sea";
  if (lat >= -10 && lat <= 55 && lon > 95 && lon <= 170) return "Indo-Pacific / WestPac";
  if (lat >= 40 && lat <= 75 && lon > -55 && lon <= -15) return "North Atlantic / GIUK";
  if (lat < 24 && lat >= -60 && lon >= -120 && lon <= -30) return "Latin America / Caribbean";
  if (lat >= 10 && lat <= 45 && lon < -135) return "Central Pacific";
  return "Other Global Corridor";
}

async function fetchJsonWithTimeout<T>(url: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "HorusLens/1.0 (osint-research)" },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextWithTimeout(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; HorusLens/1.0)" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFredSeries(seriesId: string): Promise<SeriesPoint[]> {
  const csv = await fetchTextWithTimeout(
    `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${encodeURIComponent(seriesId)}`,
    9000
  );
  const points: SeriesPoint[] = [];
  for (const line of csv.split(/\r?\n/).slice(1)) {
    const [date, raw] = line.split(",");
    const val = Number(raw);
    if (!date || !Number.isFinite(val)) continue;
    points.push({ date: date.trim(), close: val });
  }
  return points.slice(-40);
}

/**
 * GDELT DOC 2.0 API: free, keyless event coverage across 65 languages.
 * The public endpoint allows about one request every 5 seconds, so retry once.
 */
const UNREST_NOISE_RE =
  /flashbacks?|premier league|la liga|serie a|champions league|world cup|\bnba\b|\bnfl\b|\bmlb\b|\bnhl\b|grand prix|formula 1|\bf1\b|transfer|innings|wicket|striker|midfielder|boxing|\bufc\b|tennis|cricket|basketball|short-term rental|real estate listing|deals of the day|book riot/i;
const UNREST_KEEP_RE =
  /protest|riot|clash|unrest|uprising|insurgen|demonstrat|rebel|militant|armed conflict|ceasefire/i;

async function fetchUnrestFallbackEvents(): Promise<GlobalEventWake[]> {
  const q =
    'protest OR riot OR insurgency OR "armed conflict" OR crackdown OR uprising when:1d -sports -football -racing -match -league';
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(
    q
  )}&hl=en-US&gl=US&ceid=US:en`;
  const xml = await fetchTextWithTimeout(url, 10000);
  const parsed = signalsXmlParser.parse(xml) as {
    rss?: { channel?: { item?: unknown } };
  };
  return recordList(parsed.rss?.channel?.item)
    .filter((rec) => {
      const title = strField(rec, "title");
      return Boolean(title) && !UNREST_NOISE_RE.test(title) && UNREST_KEEP_RE.test(title);
    })
    .slice(0, 12)
    .flatMap((rec, idx) => {
      const title = strField(rec, "title");
      const link = strField(rec, "link");
      if (!title || !link) return [];
      const parsedDate = Date.parse(strField(rec, "pubDate"));
      return [
        {
          id: `news-unrest-${idx}-${Buffer.from(link).toString("base64").slice(0, 8)}`,
          title,
          url: link,
          domain: "Google News fallback",
          country: "Global",
          language: "en",
          seenAt: Number.isNaN(parsedDate)
            ? new Date().toISOString()
            : new Date(parsedDate).toISOString(),
        },
      ];
    });
}

async function fetchGdeltEvents(): Promise<{
  ok: boolean;
  items: GlobalEventWake[];
  fallback?: boolean;
  error?: string;
}> {
  const query = "(theme:PROTEST OR theme:ARMEDCONFLICT OR theme:TERROR OR theme:REFUGEES)";
  const url = `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(
    query
  )}&mode=artlist&format=json&maxrecords=12&timespan=24h&sort=hybridrel`;
  let lastErr = "GDELT unavailable";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "HorusLens/1.0 (osint-research)" },
        signal: AbortSignal.timeout(12000),
      });
      const body = await res.text();
      if (!res.ok || !body.trimStart().startsWith("{")) {
        lastErr = `HTTP ${res.status}${res.status === 429 || /limit requests/i.test(body) ? " rate limit" : ""}`;
        if (attempt === 0) await new Promise((r) => setTimeout(r, 6000));
        continue;
      }
      const data = JSON.parse(body) as {
        articles?: Array<{
          title?: string;
          url?: string;
          seendate?: string;
          domain?: string;
          sourcecountry?: string;
          language?: string;
        }>;
      };
      const items: GlobalEventWake[] = (data.articles ?? []).flatMap((a, idx) => {
        if (!a.title || !a.url) return [];
        const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(a.seendate ?? "");
        const seenAt = m
          ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`
          : new Date().toISOString();
        return [
          {
            id: `gdelt-${idx}-${Buffer.from(a.url).toString("base64").slice(0, 8)}`,
            title: a.title.trim(),
            url: a.url,
            domain: a.domain ?? "GDELT",
            country: a.sourcecountry ?? "Global",
            language: a.language ?? "",
            seenAt,
          },
        ];
      });
      if (data.articles) return { ok: true, items };
      lastErr = "Empty GDELT response";
    } catch (err) {
      lastErr = err instanceof Error ? err.message : "Fetch failed";
    }
  }
  // The public GDELT endpoint limits requests per IP. Fall back to a live Google News
  // unrest query so the unrest/conflict domain stays covered on rate-limited networks.
  try {
    const fallbackItems = await fetchUnrestFallbackEvents();
    if (fallbackItems.length > 0) {
      return { ok: true, items: fallbackItems, fallback: true };
    }
  } catch {
    // Keep the GDELT error below
  }
  return { ok: false, items: [], error: lastErr };
}

const signalsXmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  trimValues: true,
});

function recordList(value: unknown): Array<Record<string, unknown>> {
  if (value == null) return [];
  const arr = Array.isArray(value) ? value : [value];
  return arr.filter((v): v is Record<string, unknown> => Boolean(v) && typeof v === "object");
}

function strField(rec: Record<string, unknown> | undefined, key: string): string {
  const v = rec?.[key];
  return typeof v === "string" || typeof v === "number" ? String(v) : "";
}

async function fetchFaaAirportStatus(): Promise<{
  ok: boolean;
  wakes: GeophysicalWake[];
  error?: string;
}> {
  try {
    const xml = await fetchTextWithTimeout(
      "https://nasstatus.faa.gov/api/airport-status-information",
      9000
    );
    const parsed = signalsXmlParser.parse(xml) as { AIRPORT_STATUS_INFORMATION?: Record<string, unknown> };
    const root = parsed.AIRPORT_STATUS_INFORMATION;
    if (!root) return { ok: false, wakes: [], error: "No parseable entries" };
    const updateRaw = strField(root, "Update_Time");
    const parsedTime = Date.parse(updateRaw);
    const ts = Number.isNaN(parsedTime) ? new Date().toISOString() : new Date(parsedTime).toISOString();
    const wakes: GeophysicalWake[] = [];

    for (const dType of recordList(root.Delay_type)) {
      const typeName = strField(dType, "Name") || "Airport Delay";
      for (const gd of recordList(
        (dType.Ground_Delay_List as Record<string, unknown> | undefined)?.Ground_Delay
      )) {
        const arpt = strField(gd, "ARPT");
        if (!arpt) continue;
        wakes.push({
          id: `faa-gd-${arpt}-${wakes.length}`,
          domain: "Airport Status",
          title: `${arpt} · Ground Delay Program (${typeName})`,
          detail: `Reason: ${strField(gd, "Reason") || "n/a"} · Avg ${strField(gd, "Avg") || "n/a"}${gd.Max ? ` · Max ${strField(gd, "Max")}` : ""}`,
          severity: "Moderate",
          timestamp: ts,
        });
      }
      for (const d of recordList(
        (dType.Arrival_Departure_Delay_List as Record<string, unknown> | undefined)?.Delay
      )) {
        const arpt = strField(d, "ARPT");
        if (!arpt) continue;
        const ad = recordList(d.Arrival_Departure)[0];
        wakes.push({
          id: `faa-ad-${arpt}-${wakes.length}`,
          domain: "Airport Status",
          title: `${arpt} · ${typeName}`,
          detail: `Reason: ${strField(d, "Reason") || "n/a"} · ${strField(ad, "Min") || "n/a"}${ad?.Max ? ` to ${strField(ad, "Max")}` : ""}${ad?.Trend ? ` · ${strField(ad, "Trend")}` : ""}`,
          severity: "Info",
          timestamp: ts,
        });
      }
    }
    for (const c of recordList(
      (root.Airport_Closure_List as Record<string, unknown> | undefined)?.Airport_Closure
    )) {
      const arpt = strField(c, "ARPT");
      if (!arpt) continue;
      wakes.push({
        id: `faa-closure-${arpt}-${wakes.length}`,
        domain: "Airport Status",
        title: `${arpt} · Airport Closure`,
        detail: `Reason: ${strField(c, "Reason") || "n/a"}${c.Reopen ? ` · Reopen ${strField(c, "Reopen")}` : ""}`,
        severity: "High",
        timestamp: ts,
      });
    }
    return { ok: true, wakes: wakes.slice(0, 14) };
  } catch (err) {
    return {
      ok: false,
      wakes: [],
      error: err instanceof Error ? err.message : "Fetch failed",
    };
  }
}

interface RawAdsbAircraft {
  hex?: string;
  flight?: string;
  r?: string;
  t?: string;
  alt_baro?: number | string;
  gs?: number;
  track?: number;
  squawk?: string;
  lat?: number;
  lon?: number;
  nac_p?: number;
  nic?: number;
  gpsOkBefore?: number;
}

function mapAircraftList(list: RawAdsbAircraft[], isLadd: boolean): AircraftWakeTrack[] {
  const out: AircraftWakeTrack[] = [];
  for (const ac of list) {
    if (typeof ac.lat !== "number" || typeof ac.lon !== "number" || !ac.hex) continue;
    const callsign = (ac.flight ?? "").trim() || ac.r || ac.hex.toUpperCase();
    const aircraftType = (ac.t ?? "").trim() || "UNKNOWN";
    const alt = typeof ac.alt_baro === "number" ? ac.alt_baro : null;
    out.push({
      hex: ac.hex,
      callsign,
      registration: (ac.r ?? "").trim(),
      aircraftType,
      missionClass: classifyAircraftMission(aircraftType, callsign, isLadd),
      theater: classifyTheater(ac.lat, ac.lon),
      lat: ac.lat,
      lon: ac.lon,
      altitudeFt: alt,
      groundSpeedKt: typeof ac.gs === "number" ? Math.round(ac.gs) : null,
      trackDeg: typeof ac.track === "number" ? Math.round(ac.track) : null,
      squawk: (ac.squawk ?? "").trim(),
      isLadd,
    });
  }
  return out;
}

function extractGpsJammingWakes(list: RawAdsbAircraft[]): GpsJammingWake[] {
  const out: GpsJammingWake[] = [];
  const seen = new Set<string>();
  for (const ac of list) {
    if (typeof ac.lat !== "number" || typeof ac.lon !== "number" || !ac.hex) continue;
    if (seen.has(ac.hex)) continue;
    const alt = typeof ac.alt_baro === "number" ? ac.alt_baro : null;
    if (alt !== null && alt < 1500) continue;

    // NACp = 0 means the transponder reports no accuracy data. It is not evidence of jamming.
    const nacDegraded = typeof ac.nac_p === "number" && ac.nac_p >= 1 && ac.nac_p <= 5;
    const recentGpsDrop = typeof ac.gpsOkBefore === "number";
    if (!nacDegraded && !recentGpsDrop) continue;

    seen.add(ac.hex);
    const callsign = (ac.flight ?? "").trim() || ac.r || ac.hex.toUpperCase();
    const aircraftType = (ac.t ?? "").trim() || "UNKNOWN";
    const theater = classifyTheater(ac.lat, ac.lon);
    out.push({
      hex: ac.hex,
      callsign,
      aircraftType,
      theater,
      lat: ac.lat,
      lon: ac.lon,
      nacP: typeof ac.nac_p === "number" ? ac.nac_p : null,
      nic: typeof ac.nic === "number" ? ac.nic : null,
      gpsLostAt: recentGpsDrop ? new Date(ac.gpsOkBefore! * 1000).toISOString() : undefined,
      severity:
        (typeof ac.nac_p === "number" && ac.nac_p >= 1 && ac.nac_p <= 2) ||
        theater === "Europe / Baltic / Black Sea" ||
        theater === "MENA / Levant / Red Sea"
          ? "High"
          : "Moderate",
    });
  }
  return out.slice(0, 30);
}

const WIKI_IGNORE_RE =
  /^(Main_Page|Special:|Wikipedia:|Portal:|File:|Help:|Template:|Category:|الصفحة_الرئيسية|الصفحة_الرئيسة|Заглавная_страница|Служебная:|メインページ|特別:|首页|대문|Ana_Sayfa|मुख्य_पृष्ठ|Halaman_Utama|Página_principal|Pagina_principale|Головна_сторінка|صفحهٔ_اصلی|עמוד_ראשי|Special%3A|Cookie|YouTube|Google|ChatGPT|Pornhub|XVideos)/i;

async function fetchWikiPreTremors(): Promise<{
  ok: boolean;
  items: WikiPreTremor[];
  error?: string;
}> {
  const projects: Array<{ host: string; lang: LanguageCode }> = [
    { host: "ar.wikipedia", lang: "AR" },
    { host: "ru.wikipedia", lang: "RU" },
    { host: "zh.wikipedia", lang: "ZH" },
    { host: "ja.wikipedia", lang: "JA" },
    { host: "fr.wikipedia", lang: "FR" },
    { host: "de.wikipedia", lang: "DE" },
    { host: "es.wikipedia", lang: "ES" },
    { host: "en.wikipedia", lang: "EN" },
    { host: "ko.wikipedia", lang: "KO" },
    { host: "tr.wikipedia", lang: "TR" },
    { host: "hi.wikipedia", lang: "HI" },
    { host: "id.wikipedia", lang: "ID" },
    { host: "pt.wikipedia", lang: "PT" },
    { host: "it.wikipedia", lang: "IT" },
    { host: "uk.wikipedia", lang: "UK" },
    { host: "fa.wikipedia", lang: "FA" },
    { host: "he.wikipedia", lang: "HE" },
  ];

  // Try yesterday first, fall back to 2 days ago if REST metrics haven't closed UTC day yet
  const candidateDays = [1, 2].map((daysAgo) => {
    const d = new Date(Date.now() - daysAgo * 86400000);
    return {
      path: d.toISOString().slice(0, 10).replace(/-/g, "/"),
      label: d.toISOString().slice(0, 10),
    };
  });

  const collected: WikiPreTremor[] = [];
  let anySuccess = false;

  await Promise.all(
    projects.map(async (proj) => {
      for (const day of candidateDays) {
        try {
          const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/top/${proj.host}/all-access/${day.path}`;
          const data = await fetchJsonWithTimeout<{
            items?: Array<{
              articles?: Array<{ article: string; views: number; rank: number }>;
            }>;
          }>(url);

          const articles = data.items?.[0]?.articles ?? [];
          if (articles.length === 0) continue;
          anySuccess = true;

          let kept = 0;
          for (const a of articles) {
            if (!a.article || WIKI_IGNORE_RE.test(a.article)) continue;
            if (a.article.includes(":")) continue;
            const decoded = a.article.replace(/_/g, " ");
            collected.push({
              project: proj.host,
              language: proj.lang,
              article: decoded,
              views: a.views,
              rank: a.rank,
              date: day.label,
              url: `https://${proj.host}.org/wiki/${encodeURIComponent(a.article)}`,
            });
            kept++;
            if (kept >= 5) break;
          }
          break;
        } catch {
          // Try earlier UTC day
        }
      }
    })
  );

  await translateWikiPreTremors(collected).catch((err) =>
    console.warn("Wiki translation warning:", err instanceof Error ? err.message : err)
  );

  return {
    ok: anySuccess,
    items: collected,
    error: anySuccess ? undefined : "Wikimedia pageview metrics unavailable",
  };
}

async function verifyAsnWithRipeBgp(blackouts: InternetBlackoutWake[]): Promise<boolean> {
  // Cross-verify top 4 ASN blackout alerts via RIPEstat BGP routing-status (0 API cost)
  const asnCandidates = blackouts
    .filter((b) => /^\d+$/.test(b.entityCode))
    .slice(0, 4);

  if (asnCandidates.length === 0) return false;
  let anyVerified = false;

  await Promise.all(
    asnCandidates.map(async (alert) => {
      try {
        const url = `https://stat.ripe.net/data/routing-status/data.json?resource=AS${alert.entityCode}`;
        const res = await fetchJsonWithTimeout<{
          data?: {
            announced_space?: { v4?: { prefixes?: number } };
            visibility?: { v4?: { ris_peers_seeing?: number } };
          };
        }>(url);

        const prefixes = res.data?.announced_space?.v4?.prefixes ?? 0;
        const peers = res.data?.visibility?.v4?.ris_peers_seeing ?? 0;
        anyVerified = true;
        alert.ripeVerified = {
          announcedPrefixesV4: prefixes,
          risPeersSeeing: peers,
          visibilityStatus:
            peers === 0
              ? "Unverified"
              : prefixes === 0
              ? "Zero / Dark"
              : peers < 150
              ? "Degraded"
              : "Visible",
        };
      } catch {
        // Non-fatal per ASN
      }
    })
  );

  return anyVerified;
}

const MACRO_BENCHMARKS: Array<{
  symbol: string;
  label: string;
  category: MacroMarketWake["category"];
  unit: string;
  highPctThreshold: number;
  highAbsThreshold?: number;
}> = [
  {
    symbol: "BZ=F",
    label: "Brent Crude Futures",
    category: "Commodities",
    unit: "USD/bbl",
    highPctThreshold: 2.0,
  },
  {
    symbol: "HG=F",
    label: "Dr. Copper Futures",
    category: "Commodities",
    unit: "USD/lb",
    highPctThreshold: 2.0,
  },
  {
    symbol: "NG=F",
    label: "Henry Hub Natural Gas",
    category: "Commodities",
    unit: "USD/MMBtu",
    highPctThreshold: 4.5,
  },
  {
    symbol: "ZW=F",
    label: "CBOT Wheat Futures",
    category: "Commodities",
    unit: "USc/bu",
    highPctThreshold: 2.5,
  },
  {
    symbol: "BDRY",
    label: "Baltic Dry Bulk Freight ETF",
    category: "Commodities",
    unit: "USD",
    highPctThreshold: 3.5,
  },
  {
    symbol: "GC=F",
    label: "Gold Sovereign Hedge",
    category: "Commodities",
    unit: "USD/oz",
    highPctThreshold: 1.5,
  },
  {
    symbol: "^TNX",
    label: "US 10Y Treasury Yield",
    category: "Sovereign Rates",
    unit: "%",
    highPctThreshold: 1.5,
    highAbsThreshold: 4.75,
  },
  {
    symbol: "^IRX",
    label: "US 13-Week T-Bill Yield",
    category: "Sovereign Rates",
    unit: "%",
    highPctThreshold: 2.0,
  },
  {
    symbol: "^TYX",
    label: "US 30Y Treasury Yield",
    category: "Sovereign Rates",
    unit: "%",
    highPctThreshold: 1.5,
    highAbsThreshold: 4.95,
  },
  {
    symbol: "JPY=X",
    label: "USD / JPY Carry Cross",
    category: "FX & Carry",
    unit: "JPY",
    highPctThreshold: 1.0,
    highAbsThreshold: 158,
  },
  {
    symbol: "DX-Y.NYB",
    label: "US Dollar Index (DXY)",
    category: "FX & Carry",
    unit: "pts",
    highPctThreshold: 0.75,
  },
  {
    symbol: "^VIX",
    label: "CBOE Volatility Index",
    category: "Volatility & Fiscal",
    unit: "pts",
    highPctThreshold: 8.0,
    highAbsThreshold: 24,
  },
];

interface SeriesPoint {
  date: string;
  close: number;
}

function pearsonCorrelation(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 15) return 0;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += xs[i];
    sumY += ys[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const den = Math.sqrt(denX * denY);
  return den === 0 ? 0 : num / den;
}

function computeLeadLagCorrelations(
  seriesBySymbol: Map<string, { label: string; points: SeriesPoint[] }>
): MacroLeadLagCorrelation[] {
  const returnsBySymbol = new Map<string, { label: string; byDate: Map<string, number> }>();

  for (const [sym, entry] of seriesBySymbol.entries()) {
    const pts = entry.points;
    if (pts.length < 25) continue;
    const byDate = new Map<string, number>();
    for (let i = 1; i < pts.length; i++) {
      if (pts[i - 1].close > 0) {
        byDate.set(pts[i].date, (pts[i].close - pts[i - 1].close) / pts[i - 1].close);
      }
    }
    returnsBySymbol.set(sym, { label: entry.label, byDate });
  }

  const candidatePairs: Array<[string, string]> = [
    ["^TNX", "JPY=X"],
    ["JPY=X", "^VIX"],
    ["DX-Y.NYB", "GC=F"],
    ["^TNX", "BZ=F"],
    ["HG=F", "BZ=F"],
    ["BDRY", "HG=F"],
    ["NG=F", "BZ=F"],
    ["ZW=F", "BZ=F"],
    ["^VIX", "GC=F"],
    ["^TYX", "DX-Y.NYB"],
  ];

  const correlations: MacroLeadLagCorrelation[] = [];

  for (const [leaderSym, followerSym] of candidatePairs) {
    const lead = returnsBySymbol.get(leaderSym);
    const fol = returnsBySymbol.get(followerSym);
    if (!lead || !fol) continue;

    const leadDates = Array.from(lead.byDate.keys()).sort();
    const folDates = Array.from(fol.byDate.keys()).sort();
    const folIndexByDate = new Map<string, number>();
    folDates.forEach((d, idx) => folIndexByDate.set(d, idx));

    let bestLag = 1;
    let bestR = 0;
    let bestN = 0;

    for (const lag of [1, 2, 3, 5]) {
      const xs: number[] = [];
      const ys: number[] = [];
      for (const d of leadDates) {
        const fIdx = folIndexByDate.get(d);
        if (fIdx === undefined || fIdx + lag >= folDates.length) continue;
        const lv = lead.byDate.get(d);
        const fv = fol.byDate.get(folDates[fIdx + lag]);
        if (typeof lv === "number" && typeof fv === "number") {
          xs.push(lv);
          ys.push(fv);
        }
      }
      if (xs.length < 20) continue;
      const r = pearsonCorrelation(xs, ys);
      if (Math.abs(r) > Math.abs(bestR)) {
        bestR = r;
        bestLag = lag;
        bestN = xs.length;
      }
    }

    if (Math.abs(bestR) >= 0.24 && bestN >= 20) {
      const roundedR = Number(bestR.toFixed(2));
      const direction = roundedR > 0 ? "moves synchronously with" : "reprices inversely against";
      correlations.push({
        id: `ll-${leaderSym.replace(/[^a-z0-9]/gi, "")}-${followerSym.replace(/[^a-z0-9]/gi, "")}`,
        leaderSymbol: leaderSym,
        leaderLabel: lead.label,
        followerSymbol: followerSym,
        followerLabel: fol.label,
        lagDays: bestLag,
        pearsonR: roundedR,
        sampleDays: bestN,
        interpretation: `${lead.label} leads ${fol.label} by ${bestLag} trading day(s) (r=${roundedR}, ${direction} prior moves over ${bestN} sessions).`,
      });
    }
  }

  return correlations.sort((a, b) => Math.abs(b.pearsonR) - Math.abs(a.pearsonR)).slice(0, 5);
}

async function fetchMacroEconomicWakes(): Promise<{
  ok: boolean;
  items: MacroMarketWake[];
  macroLeadLag: MacroLeadLagCorrelation[];
  secCorporatePulse?: SecCorporatePulse;
  liquidityPlumbing: LiquidityPlumbingSnapshot;
  error?: string;
}> {
  const items: MacroMarketWake[] = [];
  const nowIso = new Date().toISOString();
  const seriesBySymbol = new Map<string, { label: string; points: SeriesPoint[] }>();
  const liquidityPlumbing: LiquidityPlumbingSnapshot = {};
  let secCorporatePulse: SecCorporatePulse | undefined;

  const quoteResults = await Promise.allSettled(
    MACRO_BENCHMARKS.map(async (b) => {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
        b.symbol
      )}?range=3mo&interval=1d`;
      const res = await fetchJsonWithTimeout<{
        chart?: {
          result?: Array<{
            meta?: {
              regularMarketPrice?: number;
              chartPreviousClose?: number;
              regularMarketTime?: number;
            };
            timestamp?: number[];
            indicators?: {
              quote?: Array<{ close?: Array<number | null> }>;
            };
          }>;
        };
      }>(url);
      const r0 = res.chart?.result?.[0];
      const meta = r0?.meta;
      const price = meta?.regularMarketPrice;
      const prev = meta?.chartPreviousClose;
      if (typeof price !== "number") return null;

      const tsList = r0?.timestamp ?? [];
      const rawCloses = r0?.indicators?.quote?.[0]?.close ?? [];
      const points: SeriesPoint[] = [];
      for (let i = 0; i < Math.min(tsList.length, rawCloses.length); i++) {
        const c = rawCloses[i];
        if (typeof c === "number" && Number.isFinite(c)) {
          points.push({ date: new Date(tsList[i] * 1000).toISOString().slice(0, 10), close: c });
        }
      }
      seriesBySymbol.set(b.symbol, { label: b.label, points });

      const baselineWindow = points.slice(-21, -1).map((p) => p.close);
      let mean20d: number | undefined;
      let zScore: number | undefined;
      if (baselineWindow.length >= 10) {
        const m = baselineWindow.reduce((acc, v) => acc + v, 0) / baselineWindow.length;
        const variance =
          baselineWindow.reduce((acc, v) => acc + (v - m) ** 2, 0) / baselineWindow.length;
        const sd = Math.sqrt(variance);
        mean20d = Number(m.toFixed(b.unit === "%" || b.unit === "JPY" ? 3 : 2));
        if (sd > 1e-6) {
          zScore = Number(((price - m) / sd).toFixed(2));
        }
      }

      const prevClose =
        points.length >= 2 ? points[points.length - 2].close : typeof prev === "number" ? prev : undefined;
      const chg =
        typeof prevClose === "number" && prevClose > 0
          ? Number((((price - prevClose) / prevClose) * 100).toFixed(2))
          : undefined;
      const isHigh =
        (typeof zScore === "number" && Math.abs(zScore) >= 2.0) ||
        (typeof chg === "number" && Math.abs(chg) >= b.highPctThreshold) ||
        (b.highAbsThreshold !== undefined && price >= b.highAbsThreshold);
      const isMod =
        !isHigh &&
        ((typeof zScore === "number" && Math.abs(zScore) >= 1.15) ||
          (typeof chg === "number" && Math.abs(chg) >= 1.0));
      const ts = meta?.regularMarketTime
        ? new Date(meta.regularMarketTime * 1000).toISOString()
        : nowIso;

      const parts: string[] = [];
      if (typeof chg === "number") parts.push(`${chg >= 0 ? "+" : ""}${chg}% 1d`);
      if (typeof zScore === "number") parts.push(`20d z=${zScore >= 0 ? "+" : ""}${zScore}σ`);
      if (b.highAbsThreshold && price >= b.highAbsThreshold) parts.push("Elevated threshold");

      return {
        id: `macro-${b.symbol.replace(/[^a-z0-9]/gi, "").toLowerCase()}`,
        symbol: b.symbol,
        label: b.label,
        category: b.category,
        value: Number(price.toFixed(b.unit === "%" || b.unit === "JPY" ? 3 : 2)),
        unit: b.unit,
        changePercent: chg,
        zScore,
        baseline20dMean: mean20d,
        detail: parts.length > 0 ? parts.join(" · ") : "Live benchmark",
        stressLevel: isHigh ? "High" : isMod ? "Moderate" : "Info",
        timestamp: ts,
      } satisfies MacroMarketWake;
    })
  );

  for (const q of quoteResults) {
    if (q.status === "fulfilled" && q.value) {
      items.push(q.value);
    }
  }

  // FRED keyless CSV series: credit spreads, jobless claims and broad dollar index.
  const fredSpecs: Array<{
    id: string;
    symbol: string;
    label: string;
    unit: string;
    highAbs?: number;
    modAbs?: number;
  }> = [
    { id: "BAMLH0A0HYM2", symbol: "FRED-HY", label: "US High-Yield Credit Spread (OAS)", unit: "%", highAbs: 4.5, modAbs: 3.5 },
    { id: "BAMLC0A0CM", symbol: "FRED-IG", label: "US Investment-Grade Credit Spread (OAS)", unit: "%", highAbs: 1.5, modAbs: 1.25 },
    { id: "ICSA", symbol: "FRED-CLAIMS", label: "US Initial Jobless Claims", unit: "k" },
    { id: "DTWEXBGS", symbol: "FRED-DXY", label: "Fed Broad Dollar Index (FRED, not ICE DXY)", unit: "pts" },
  ];
  const fredResults = await Promise.allSettled(fredSpecs.map((spec) => fetchFredSeries(spec.id)));
  fredResults.forEach((result, idx) => {
    if (result.status !== "fulfilled" || result.value.length < 2) return;
    const spec = fredSpecs[idx];
    const points = result.value;
    const factor = spec.id === "ICSA" ? 1 / 1000 : 1;
    const closes = points.map((p) => p.close * factor);
    const latest = closes[closes.length - 1];
    const prev = closes[closes.length - 2];
    const baseline = closes.slice(-31, -1);
    const mean = baseline.reduce((a, b) => a + b, 0) / baseline.length;
    const sd = Math.sqrt(baseline.reduce((a, b) => a + (b - mean) ** 2, 0) / baseline.length);
    const z = sd > 1e-6 ? Number(((latest - mean) / sd).toFixed(2)) : undefined;
    const chg = prev > 0 ? Number((((latest - prev) / prev) * 100).toFixed(2)) : undefined;
    const stressHigh =
      (spec.highAbs !== undefined && latest >= spec.highAbs) ||
      (z !== undefined && z >= 2.5) ||
      (spec.id === "ICSA" && chg !== undefined && chg >= 10);
    const stressMod =
      (spec.modAbs !== undefined && latest >= spec.modAbs) ||
      (z !== undefined && z >= 1.5) ||
      (spec.id === "ICSA" && chg !== undefined && chg >= 5);
    const detailParts = [points[points.length - 1].date];
    if (chg !== undefined) detailParts.push(`${chg >= 0 ? "+" : ""}${chg}% vs prior`);
    if (z !== undefined) detailParts.push(`z=${z >= 0 ? "+" : ""}${z}σ`);
    items.push({
      id: `macro-${spec.symbol.toLowerCase()}`,
      symbol: spec.symbol,
      label: spec.label,
      category: "Credit & Labor",
      value: Number(latest.toFixed(spec.unit === "%" ? 2 : 0)),
      unit: spec.unit,
      changePercent: chg,
      zScore: z,
      baseline20dMean: Number(mean.toFixed(2)),
      detail: detailParts.join(" · "),
      stressLevel: stressHigh ? "High" : stressMod ? "Moderate" : "Info",
      timestamp: nowIso,
    });
  });

  // Derive 10Y - 3M Yield Curve Spread (bps)
  const y10 = items.find((m) => m.symbol === "^TNX")?.value;
  const y3m = items.find((m) => m.symbol === "^IRX")?.value;
  const y30 = items.find((m) => m.symbol === "^TYX")?.value;
  if (typeof y10 === "number") liquidityPlumbing.yield10y = y10;
  if (typeof y3m === "number") liquidityPlumbing.yield3m = y3m;
  if (typeof y30 === "number") liquidityPlumbing.yield30y = y30;
  if (typeof y10 === "number" && typeof y3m === "number") {
    const spreadBps = Math.round((y10 - y3m) * 100);
    liquidityPlumbing.spread10y3mBps = spreadBps;
    items.push({
      id: "macro-10y3m-spread",
      symbol: "10Y-3M",
      label: "Treasury Curve Spread (10Y-3M)",
      category: "Liquidity & Plumbing",
      value: spreadBps,
      unit: "bps",
      detail: `10Y ${y10}% vs 3M ${y3m}% · ${spreadBps < 0 ? "Inverted curve" : spreadBps < 25 ? "Flat curve regime" : "Positive slope"}`,
      stressLevel: spreadBps < -15 ? "High" : spreadBps < 20 ? "Moderate" : "Info",
      timestamp: nowIso,
    });
  }

  // Parallel fetch: NY Fed SOFR + NY Fed ON RRP + US Treasury Debt & Settled Auctions + ECB FX + SEC EDGAR EFTS
  const d7 = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const d30 = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const d14 = new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10);
  const dToday = new Date().toISOString().slice(0, 10);
  const secQuery = `"force majeure" OR "export control" OR "credit facility" OR "material impairment"`;

  const [sofrRes, rrpRes, debtRes, aucRes, ecbRes, efts7Res, efts30Res] = await Promise.allSettled([
    fetchJsonWithTimeout<{
      refRates?: Array<{
        effectiveDate?: string;
        percentRate?: number;
        percentPercentile1?: number;
        percentPercentile99?: number;
        volumeInBillions?: number;
      }>;
    }>("https://markets.newyorkfed.org/api/rates/secured/sofr/last/10.json"),
    fetchJsonWithTimeout<{
      repo?: {
        operations?: Array<{
          operationDate?: string;
          totalAmtAccepted?: number;
        }>;
      };
    }>(`https://markets.newyorkfed.org/api/rp/reverserepo/propositions/search.json?startDate=${d14}`),
    fetchJsonWithTimeout<{
      data?: Array<{ record_date?: string; tot_pub_debt_out_amt?: string }>;
    }>("https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/debt_to_penny?sort=-record_date&page[size]=2"),
    fetchJsonWithTimeout<{
      data?: Array<{
        record_date?: string;
        security_type?: string;
        security_term?: string;
        bid_to_cover_ratio?: string;
        primary_dealer_accepted?: string;
        comp_accepted?: string;
      }>;
    }>("https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/od/auctions_query?sort=-record_date&page[size]=60"),
    (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      try {
        const res = await fetch("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml", {
          signal: controller.signal,
          headers: { "User-Agent": "HorusLens/1.0 (osint@horuslens.org)" },
        });
        return res.ok ? await res.text() : "";
      } finally {
        clearTimeout(timer);
      }
    })(),
    fetchJsonWithTimeout<{
      hits?: {
        total?: { value?: number };
        hits?: Array<{
          _source?: {
            display_names?: string[];
            form?: string;
            items?: string[];
            file_date?: string;
            adsh?: string;
          };
        }>;
      };
    }>(
      `https://efts.sec.gov/LATEST/search-index?q=${encodeURIComponent(
        secQuery
      )}&forms=8-K&dateRange=custom&startdt=${d7}&enddt=${dToday}`
    ),
    fetchJsonWithTimeout<{ hits?: { total?: { value?: number } } }>(
      `https://efts.sec.gov/LATEST/search-index?q=${encodeURIComponent(
        secQuery
      )}&forms=8-K&dateRange=custom&startdt=${d30}&enddt=${dToday}`
    ),
  ]);

  if (sofrRes.status === "fulfilled" && sofrRes.value.refRates?.length) {
    const latest = sofrRes.value.refRates[0];
    const rates = sofrRes.value.refRates
      .map((r) => r.percentRate)
      .filter((v): v is number => typeof v === "number");
    if (typeof latest.percentRate === "number") {
      const dispBps =
        typeof latest.percentPercentile99 === "number" &&
        typeof latest.percentPercentile1 === "number"
          ? Math.round((latest.percentPercentile99 - latest.percentPercentile1) * 100)
          : undefined;
      liquidityPlumbing.sofrRate = latest.percentRate;
      liquidityPlumbing.sofrVolumeB = latest.volumeInBillions;
      liquidityPlumbing.sofrDispersionBps = dispBps;
      liquidityPlumbing.sofrDate = latest.effectiveDate;

      const meanSofr = rates.reduce((a, b) => a + b, 0) / Math.max(1, rates.length);
      const sdSofr = Math.sqrt(
        rates.reduce((a, b) => a + (b - meanSofr) ** 2, 0) / Math.max(1, rates.length)
      );
      const zSofr = sdSofr > 1e-4 ? Number(((latest.percentRate - meanSofr) / sdSofr).toFixed(2)) : undefined;

      items.push({
        id: "macro-nyfed-sofr",
        symbol: "SOFR",
        label: "NY Fed SOFR Repo Rate",
        category: "Liquidity & Plumbing",
        value: Number(latest.percentRate.toFixed(2)),
        unit: "%",
        zScore: zSofr,
        detail: `${latest.volumeInBillions ? `$${latest.volumeInBillions}B vol` : "Secured O/N"}${
          dispBps !== undefined ? ` · p99-p1 spread ${dispBps} bps` : ""
        }`,
        stressLevel:
          (dispBps !== undefined && dispBps >= 25) || (zSofr !== undefined && Math.abs(zSofr) >= 2)
            ? "High"
            : dispBps !== undefined && dispBps >= 15
            ? "Moderate"
            : "Info",
        timestamp: nowIso,
      });
    }
  }

  if (rrpRes.status === "fulfilled" && rrpRes.value.repo?.operations?.length) {
    const ops = rrpRes.value.repo.operations;
    const latestOp = ops[0];
    const priorOp = ops[Math.min(4, ops.length - 1)];
    if (typeof latestOp.totalAmtAccepted === "number") {
      const rrpB = Number((latestOp.totalAmtAccepted / 1e9).toFixed(1));
      const priorB =
        typeof priorOp?.totalAmtAccepted === "number"
          ? Number((priorOp.totalAmtAccepted / 1e9).toFixed(1))
          : rrpB;
      const delta5d = Number((rrpB - priorB).toFixed(1));
      liquidityPlumbing.rrpBalanceB = rrpB;
      liquidityPlumbing.rrpDelta5dB = delta5d;
      liquidityPlumbing.rrpDate = latestOp.operationDate;

      items.push({
        id: "macro-nyfed-rrp",
        symbol: "ON-RRP",
        label: "NY Fed Reverse Repo Cash",
        category: "Liquidity & Plumbing",
        value: rrpB,
        unit: "B USD",
        detail: `Op ${latestOp.operationDate ?? "latest"} · 5d delta ${
          delta5d >= 0 ? "+" : ""
        }${delta5d}B`,
        stressLevel: rrpB < 15 || delta5d <= -25 ? "High" : rrpB < 40 ? "Moderate" : "Info",
        timestamp: nowIso,
      });
    }
  }

  if (debtRes.status === "fulfilled" && debtRes.value.data?.[0]?.tot_pub_debt_out_amt) {
    const latest = debtRes.value.data[0];
    const prior = debtRes.value.data[1];
    const totalUsd = Number(latest.tot_pub_debt_out_amt);
    const prevUsd = prior?.tot_pub_debt_out_amt ? Number(prior.tot_pub_debt_out_amt) : totalUsd;
    const trillions = Number((totalUsd / 1e12).toFixed(3));
    const deltaB = Number(((totalUsd - prevUsd) / 1e9).toFixed(1));
    items.push({
      id: "macro-us-debt",
      symbol: "US-DEBT",
      label: "US Gross Public Debt",
      category: "Volatility & Fiscal",
      value: trillions,
      unit: "T USD",
      detail: `Record ${latest.record_date ?? "latest"} · Day delta ${
        deltaB >= 0 ? "+" : ""
      }${deltaB}B USD`,
      stressLevel: Math.abs(deltaB) >= 35 ? "Moderate" : "Info",
      timestamp: nowIso,
    });
  }

  if (aucRes.status === "fulfilled" && aucRes.value.data?.length) {
    const settled = aucRes.value.data.filter(
      (a) => a.bid_to_cover_ratio && a.bid_to_cover_ratio !== "null"
    );
    const couponFirst =
      settled.find((a) => a.security_type === "Note" || a.security_type === "Bond") ?? settled[0];
    if (couponFirst?.bid_to_cover_ratio) {
      const btc = Number(Number(couponFirst.bid_to_cover_ratio).toFixed(2));
      const dealerNum = Number(couponFirst.primary_dealer_accepted);
      const compNum = Number(couponFirst.comp_accepted);
      const dealerPct =
        Number.isFinite(dealerNum) && Number.isFinite(compNum) && compNum > 0
          ? Number(((dealerNum / compNum) * 100).toFixed(1))
          : undefined;
      liquidityPlumbing.latestAuctionTerm = `${couponFirst.security_term ?? ""} ${
        couponFirst.security_type ?? ""
      }`.trim();
      liquidityPlumbing.latestAuctionDate = couponFirst.record_date;
      liquidityPlumbing.latestAuctionBtc = btc;
      liquidityPlumbing.latestAuctionDealerPct = dealerPct;

      const isCoupon = couponFirst.security_type === "Note" || couponFirst.security_type === "Bond";
      const weakCover = (isCoupon && btc < 2.25) || (dealerPct !== undefined && dealerPct >= 22);
      items.push({
        id: "macro-ust-auction",
        symbol: "UST-AUC",
        label: `Treasury Auction (${liquidityPlumbing.latestAuctionTerm})`,
        category: "Liquidity & Plumbing",
        value: btc,
        unit: "x BTC",
        detail: `${couponFirst.record_date ?? "Recent"}${
          dealerPct !== undefined ? ` · Dealer takedown ${dealerPct}%` : ""
        }`,
        stressLevel: weakCover ? "High" : btc < 2.45 ? "Moderate" : "Info",
        timestamp: nowIso,
      });
    }
  }

  if (ecbRes.status === "fulfilled" && ecbRes.value) {
    const xml = ecbRes.value;
    const usdMatch = xml.match(/currency=['"]USD['"]\s+rate=['"]([0-9.]+)['"]/i);
    const cnyMatch = xml.match(/currency=['"]CNY['"]\s+rate=['"]([0-9.]+)['"]/i);
    if (usdMatch?.[1]) {
      items.push({
        id: "macro-eurusd",
        symbol: "EUR/USD",
        label: "ECB Reference EUR/USD",
        category: "FX & Carry",
        value: Number(Number(usdMatch[1]).toFixed(4)),
        unit: "USD",
        detail: cnyMatch?.[1] ? `EUR/CNY ref: ${cnyMatch[1]}` : "ECB Daily Reference",
        stressLevel: "Info",
        timestamp: nowIso,
      });
    }
  }

  if (efts7Res.status === "fulfilled" && typeof efts7Res.value.hits?.total?.value === "number") {
    const c7 = efts7Res.value.hits.total.value;
    const c30 =
      efts30Res.status === "fulfilled" && typeof efts30Res.value.hits?.total?.value === "number"
        ? efts30Res.value.hits.total.value
        : c7 * 4;
    const prior23 = Math.max(1, c30 - c7);
    const baselineWeeklyAvg = Number(((prior23 / 23) * 7).toFixed(1));
    const velocityDeltaPct = Number(
      (((c7 - baselineWeeklyAvg) / Math.max(1, baselineWeeklyAvg)) * 100).toFixed(1)
    );

    const topRecentFilings = (efts7Res.value.hits.hits ?? []).slice(0, 6).map((h) => ({
      entity: (h._source?.display_names?.[0] ?? "Listed Filer").trim(),
      form: h._source?.form ?? "8-K",
      items: Array.isArray(h._source?.items) ? h._source.items : [],
      fileDate: h._source?.file_date ?? dToday,
      adsh: h._source?.adsh ?? "",
    }));

    secCorporatePulse = {
      window7dCount: c7,
      window30dCount: c30,
      baselineWeeklyAvg,
      velocityDeltaPct,
      queryTerms: `force majeure · export control · credit facility · impairment`,
      topRecentFilings,
    };

    items.push({
      id: "macro-sec-efts",
      symbol: "SEC-8K",
      label: "EDGAR 8-K Stress Clauses (7d)",
      category: "Corporate Filings",
      value: c7,
      unit: "filings",
      changePercent: velocityDeltaPct,
      detail: `${velocityDeltaPct >= 0 ? "+" : ""}${velocityDeltaPct}% vs prior 23d weekly avg (${baselineWeeklyAvg}/wk)`,
      stressLevel:
        velocityDeltaPct >= 25 ? "High" : velocityDeltaPct >= 10 ? "Moderate" : "Info",
      timestamp: nowIso,
    });
  }

  const macroLeadLag = computeLeadLagCorrelations(seriesBySymbol);

  return {
    ok: items.length > 0,
    items,
    macroLeadLag,
    secCorporatePulse,
    liquidityPlumbing,
    error: items.length === 0 ? "Macro market feeds unreachable" : undefined,
  };
}

const CHOKEPOINT_SPECS = [
  { id: "cp-hormuz", name: "Strait of Hormuz", corridor: "MENA / Levant / Red Sea", lat: 26.56, lon: 56.25 },
  { id: "cp-mandeb", name: "Bab el-Mandeb", corridor: "MENA / Levant / Red Sea", lat: 12.58, lon: 43.33 },
  { id: "cp-suez", name: "Suez Corridor", corridor: "MENA / Levant / Red Sea", lat: 29.97, lon: 32.55 },
  { id: "cp-malacca", name: "Malacca Strait", corridor: "Indo-Pacific / WestPac", lat: 1.26, lon: 103.50 },
  { id: "cp-panama", name: "Panama Approaches", corridor: "Latin America / Caribbean", lat: 9.08, lon: -79.68 },
  { id: "cp-kerch", name: "Kerch / Black Sea", corridor: "Europe / Baltic / Black Sea", lat: 45.10, lon: 36.50 },
];

async function fetchMaritimeChokepoints(): Promise<{
  ok: boolean;
  items: MaritimeChokepointWake[];
  error?: string;
}> {
  const lats = CHOKEPOINT_SPECS.map((c) => c.lat).join(",");
  const lons = CHOKEPOINT_SPECS.map((c) => c.lon).join(",");
  const url = `https://marine-api.open-meteo.com/v1/marine?latitude=${lats}&longitude=${lons}&current=wave_height,wind_wave_height,ocean_current_velocity`;

  try {
    const raw = await fetchJsonWithTimeout<
      | Array<{
          current?: {
            time?: string;
            wave_height?: number;
            wind_wave_height?: number;
            ocean_current_velocity?: number;
          };
        }>
      | {
          current?: {
            time?: string;
            wave_height?: number;
            wind_wave_height?: number;
            ocean_current_velocity?: number;
          };
        }
    >(url);

    const arr = Array.isArray(raw) ? raw : [raw];
    const items: MaritimeChokepointWake[] = [];

    for (let i = 0; i < Math.min(CHOKEPOINT_SPECS.length, arr.length); i++) {
      const spec = CHOKEPOINT_SPECS[i];
      const cur = arr[i]?.current;
      if (!cur) continue;
      const wave = Number((cur.wave_height ?? 0).toFixed(2));
      const windWave = Number((cur.wind_wave_height ?? 0).toFixed(2));
      const vel = Number((cur.ocean_current_velocity ?? 0).toFixed(2));
      const seaState: MaritimeChokepointWake["seaState"] =
        wave >= 2.2 || windWave >= 1.5
          ? "Rough / Delay Risk"
          : wave >= 1.2 || windWave >= 0.85
          ? "Moderate Swell"
          : "Calm";
      items.push({
        id: spec.id,
        name: spec.name,
        corridor: spec.corridor,
        lat: spec.lat,
        lon: spec.lon,
        waveHeightM: wave,
        windWaveM: windWave,
        currentVelocityMs: vel,
        seaState,
        timestamp: cur.time ? `${cur.time}:00Z` : new Date().toISOString(),
      });
    }

    return { ok: items.length > 0, items };
  } catch (err) {
    return {
      ok: false,
      items: [],
      error: err instanceof Error ? err.message : "Open-Meteo Marine failed",
    };
  }
}

async function fetchCyberExploitPulse(): Promise<{
  ok: boolean;
  pulse?: CyberExploitPulse;
  error?: string;
}> {
  try {
    const d30 = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
    const dToday = new Date().toISOString().slice(0, 10);

    const kevPromise = (async () => {
      if (cachedKevCatalog && Date.now() < cachedKevCatalog.expiresAt) {
        return cachedKevCatalog.vulnerabilities;
      }
      const data = await fetchJsonWithTimeout<{
        vulnerabilities?: Array<{
          cveID?: string;
          vendorProject?: string;
          product?: string;
          dateAdded?: string;
          knownRansomwareCampaignUse?: string;
        }>;
      }>("https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json");
      const list = data.vulnerabilities ?? [];
      cachedKevCatalog = {
        expiresAt: Date.now() + KEV_CACHE_TTL_MS,
        vulnerabilities: list,
      };
      return list;
    })();

    const sec105Promise = fetchJsonWithTimeout<{
      hits?: {
        total?: { value?: number };
        hits?: Array<{
          _source?: {
            display_names?: string[];
            file_date?: string;
            items?: string[];
          };
        }>;
      };
    }>(
      `https://efts.sec.gov/LATEST/search-index?q=%22Item+1.05%22&forms=8-K&dateRange=custom&startdt=${d30}&enddt=${dToday}`
    );

    const [kevRes, sec105Res] = await Promise.allSettled([kevPromise, sec105Promise]);
    const vulns = kevRes.status === "fulfilled" ? kevRes.value : [];
    const nowMs = Date.now();
    const recent10d = vulns
      .filter((v) => {
        const ms = v.dateAdded ? Date.parse(v.dateAdded) : NaN;
        return !Number.isNaN(ms) && (nowMs - ms) / 86400000 <= 10;
      })
      .sort((a, b) => (a.dateAdded && b.dateAdded && a.dateAdded < b.dateAdded ? 1 : -1));

    const secCount =
      sec105Res.status === "fulfilled" ? sec105Res.value.hits?.total?.value ?? 0 : 0;
    const secFilings =
      sec105Res.status === "fulfilled"
        ? (sec105Res.value.hits?.hits ?? [])
            .filter((h) => (h._source?.items ?? []).includes("1.05"))
            .slice(0, 5)
            .map((h) => ({
              entity: (h._source?.display_names?.[0] ?? "SEC Filer").trim(),
              fileDate: h._source?.file_date ?? dToday,
            }))
        : [];

    if (vulns.length === 0 && secCount === 0) {
      return { ok: false, error: "CISA KEV / SEC Item 1.05 unavailable" };
    }

    return {
      ok: true,
      pulse: {
        recent10dKevCount: recent10d.length,
        totalCatalogCount: vulns.length,
        ransomwareLinkedCount: recent10d.filter((v) => v.knownRansomwareCampaignUse === "Known").length,
        secItem105Count30d: secCount,
        topRecentCves: recent10d.slice(0, 6).map((v) => ({
          cveId: v.cveID ?? "CVE",
          vendor: v.vendorProject ?? "Vendor",
          product: v.product ?? "Product",
          dateAdded: v.dateAdded ?? "",
          ransomwareUse: v.knownRansomwareCampaignUse ?? "Unknown",
        })),
        recentItem105Filings: secFilings,
      },
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Cyber pulse error" };
  }
}

async function computeMacroReturnCones(indicators: MacroMarketWake[]): Promise<MacroReturnCone[]> {
  const candidates = indicators
    .filter(
      (m) =>
        (m.category === "Commodities" || m.category === "Sovereign Rates" || m.category === "FX & Carry" || m.symbol === "^VIX") &&
        (m.stressLevel !== "Info" || (typeof m.zScore === "number" && Math.abs(m.zScore) >= 0.9))
    )
    .slice(0, 4);

  if (candidates.length === 0) return [];
  const cones: MacroReturnCone[] = [];

  await Promise.allSettled(
    candidates.map(async (m) => {
      const cacheHit = cachedMonthly10y.get(m.symbol);
      let points = cacheHit && Date.now() < cacheHit.expiresAt ? cacheHit.points : [];

      if (points.length === 0) {
        const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
          m.symbol
        )}?range=10y&interval=1mo`;
        const res = await fetchJsonWithTimeout<{
          chart?: {
            result?: Array<{
              timestamp?: number[];
              indicators?: { quote?: Array<{ close?: Array<number | null> }> };
            }>;
          };
        }>(url);
        const r0 = res.chart?.result?.[0];
        const tsList = r0?.timestamp ?? [];
        const closes = r0?.indicators?.quote?.[0]?.close ?? [];
        points = [];
        for (let i = 0; i < Math.min(tsList.length, closes.length); i++) {
          const c = closes[i];
          if (typeof c === "number" && Number.isFinite(c) && c > 0) {
            points.push({ date: new Date(tsList[i] * 1000).toISOString().slice(0, 10), close: c });
          }
        }
        if (points.length > 0) {
          cachedMonthly10y.set(m.symbol, { expiresAt: Date.now() + CONE_CACHE_TTL_MS, points });
        }
      }

      if (points.length < 18) return;
      const isUpRegime = (m.zScore ?? m.changePercent ?? 0) >= 0;
      const monthlyReturns: number[] = [];
      for (let i = 1; i < points.length; i++) {
        monthlyReturns.push(((points[i].close - points[i - 1].close) / points[i - 1].close) * 100);
      }

      // Match prior months where trailing 1m move matched today's regime direction & magnitude (>= 3% move, or >= 1.5% for FX/rates)
      const moveThresh = m.category === "FX & Carry" || m.category === "Sovereign Rates" ? 1.5 : 3.5;
      const nextMonthOutcomes: number[] = [];
      for (let i = 0; i < monthlyReturns.length - 1; i++) {
        const cur = monthlyReturns[i];
        const next = monthlyReturns[i + 1];
        if (isUpRegime ? cur >= moveThresh : cur <= -moveThresh) {
          nextMonthOutcomes.push(next);
        }
      }

      if (nextMonthOutcomes.length < 5) return;
      const sorted = [...nextMonthOutcomes].sort((a, b) => a - b);
      const q = (p: number) => Number(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))].toFixed(2));
      const posRate = Math.round(
        (nextMonthOutcomes.filter((x) => x > 0).length / nextMonthOutcomes.length) * 100
      );

      cones.push({
        id: `cone-${m.symbol.replace(/[^a-z0-9]/gi, "").toLowerCase()}`,
        symbol: m.symbol,
        label: m.label,
        triggerCondition: `${isUpRegime ? "Upward" : "Downward"} shock regime (${
          typeof m.zScore === "number" ? `z=${m.zScore >= 0 ? "+" : ""}${m.zScore}σ` : m.detail
        }) matched ${nextMonthOutcomes.length} historical 10y months (>=${moveThresh}% move)`,
        historicalSamples: nextMonthOutcomes.length,
        medianNext30dPct: q(0.5),
        p25Next30dPct: q(0.25),
        p75Next30dPct: q(0.75),
        positiveRatePct: posRate,
      });
    })
  );

  return cones;
}

export async function getNegativeSpaceSnapshot(
  forceRefresh = false
): Promise<NegativeSpaceSnapshot> {
  if (!forceRefresh && cachedSignals && Date.now() < cachedSignals.expiresAt) {
    return { ...cachedSignals.data, cached: true };
  }

  const feeds: SignalFeedStatus[] = [];
  let milTracks: AircraftWakeTrack[] = [];
  let laddTracks: AircraftWakeTrack[] = [];
  let rawMilList: RawAdsbAircraft[] = [];
  let rawLaddList: RawAdsbAircraft[] = [];
  const internetBlackouts: InternetBlackoutWake[] = [];
  const geophysicalWakes: GeophysicalWake[] = [];
  const globalEvents: GlobalEventWake[] = [];

  const nowSec = Math.floor(Date.now() / 1000);
  const iodaUrl = `https://api.ioda.inetintel.cc.gatech.edu/v2/outages/alerts?from=${
    nowSec - 86400
  }&until=${nowSec}`;

  const [
    milRes,
    laddRes,
    iodaRes,
    usgsRes,
    eonetRes,
    sigmetRes,
    swpcRes,
    wikiRes,
    macroRes,
    marineRes,
    cyberRes,
    gdeltRes,
    faaRes,
  ] = await Promise.allSettled([
    fetchJsonWithTimeout<{ ac?: RawAdsbAircraft[] }>("https://api.adsb.lol/v2/mil"),
    fetchJsonWithTimeout<{ ac?: RawAdsbAircraft[] }>("https://api.adsb.lol/v2/ladd"),
    fetchJsonWithTimeout<{
      data?: Array<{
        datasource?: string;
        entity?: { code?: string; name?: string; type?: string };
        time?: number;
        level?: string;
        value?: number;
        historyValue?: number;
      }>;
    }>(iodaUrl),
    fetchJsonWithTimeout<{
      features?: Array<{
        id?: string;
        properties?: { mag?: number; place?: string; time?: number; url?: string; tsunami?: number };
        geometry?: { coordinates?: [number, number, number] };
      }>;
    }>("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson"),
    fetchJsonWithTimeout<{
      events?: Array<{
        id?: string;
        title?: string;
        link?: string;
        categories?: Array<{ title?: string }>;
        geometry?: Array<{ date?: string; coordinates?: number[] }>;
      }>;
    }>("https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=20"),
    fetchJsonWithTimeout<
      Array<{
        icaoId?: string;
        firName?: string;
        issueTime?: string;
        hazard?: string;
        qualifier?: string;
        top?: number;
        coords?: Array<{ lat?: number; lon?: number }>;
      }>
    >("https://aviationweather.gov/api/data/sigmet?format=json"),
    fetchJsonWithTimeout<
      Array<{ product_id?: string; issue_datetime?: string; message?: string }>
    >("https://services.swpc.noaa.gov/products/alerts.json"),
    fetchWikiPreTremors(),
    fetchMacroEconomicWakes(),
    fetchMaritimeChokepoints(),
    fetchCyberExploitPulse(),
    fetchGdeltEvents(),
    fetchFaaAirportStatus(),
  ]);

  if (milRes.status === "fulfilled") {
    rawMilList = milRes.value.ac ?? [];
    milTracks = mapAircraftList(rawMilList, false);
    feeds.push({
      id: "adsb-mil",
      name: "adsb.lol Military ADS-B",
      domain: "Airspace Wakes",
      status: "ok",
      count: milTracks.length,
    });
  } else {
    feeds.push({
      id: "adsb-mil",
      name: "adsb.lol Military ADS-B",
      domain: "Airspace Wakes",
      status: "error",
      count: 0,
      error: milRes.reason instanceof Error ? milRes.reason.message : "Failed",
    });
  }

  if (laddRes.status === "fulfilled") {
    rawLaddList = laddRes.value.ac ?? [];
    laddTracks = mapAircraftList(rawLaddList, true);
    feeds.push({
      id: "adsb-ladd",
      name: "adsb.lol LADD Privacy-Masked",
      domain: "Masked Airspace",
      status: "ok",
      count: laddTracks.length,
    });
  } else {
    feeds.push({
      id: "adsb-ladd",
      name: "adsb.lol LADD Privacy-Masked",
      domain: "Masked Airspace",
      status: "error",
      count: 0,
      error: laddRes.reason instanceof Error ? laddRes.reason.message : "Failed",
    });
  }

  if (iodaRes.status === "fulfilled") {
    const seenEntity = new Set<string>();
    const rawAlerts = iodaRes.value.data ?? [];
    for (const alert of rawAlerts) {
      if (alert.level !== "critical" && alert.level !== "warning") continue;
      const code = alert.entity?.code ?? "";
      const name = alert.entity?.name ?? code;
      const val = Number(alert.value ?? 0);
      const hist = Number(alert.historyValue ?? 0);
      if (!code || hist <= 0 || val >= hist) continue;
      const dropPct = Math.round(((hist - val) / hist) * 100);
      if (dropPct < 10) continue;
      const dedupeKey = `${code}-${alert.datasource}`;
      if (seenEntity.has(dedupeKey)) continue;
      seenEntity.add(dedupeKey);

      internetBlackouts.push({
        entityCode: code,
        entityName: name,
        entityType: alert.entity?.type ?? "network",
        datasource: alert.datasource ?? "bgp",
        level: alert.level === "critical" ? "critical" : "warning",
        dropPercent: dropPct,
        currentValue: Math.round(val),
        baselineValue: Math.round(hist),
        timestamp: alert.time ? new Date(alert.time * 1000).toISOString() : new Date().toISOString(),
      });
    }
    internetBlackouts.sort((a, b) => b.dropPercent - a.dropPercent);
    feeds.push({
      id: "ioda-outages",
      name: "IODA Internet Blackout Telemetry",
      domain: "Telecom & BGP",
      status: "ok",
      count: internetBlackouts.length,
    });

    const ripeOk = await verifyAsnWithRipeBgp(internetBlackouts);
    feeds.push({
      id: "ripestat-bgp",
      name: "RIPEstat BGP Cross-Check",
      domain: "Routing Verification",
      status: ripeOk ? "ok" : "error",
      count: internetBlackouts.filter((b) => Boolean(b.ripeVerified)).length,
      error: ripeOk ? undefined : "No ASN verified",
    });
  } else {
    feeds.push({
      id: "ioda-outages",
      name: "IODA Internet Blackout Telemetry",
      domain: "Telecom & BGP",
      status: "error",
      count: 0,
      error: iodaRes.reason instanceof Error ? iodaRes.reason.message : "Failed",
    });
  }

  if (usgsRes.status === "fulfilled") {
    const features = usgsRes.value.features ?? [];
    for (const f of features) {
      const mag = f.properties?.mag ?? 0;
      const depth = f.geometry?.coordinates?.[2] ?? 0;
      geophysicalWakes.push({
        id: `usgs-${f.id ?? Math.random()}`,
        domain: "Seismic",
        title: `M${mag.toFixed(1)} · ${f.properties?.place ?? "Unknown location"}`,
        detail: `Depth ${depth.toFixed(1)} km${f.properties?.tsunami ? " · Tsunami watch" : ""}`,
        lon: f.geometry?.coordinates?.[0],
        lat: f.geometry?.coordinates?.[1],
        severity: mag >= 5.5 ? "High" : "Moderate",
        timestamp: f.properties?.time
          ? new Date(f.properties.time).toISOString()
          : new Date().toISOString(),
        url: f.properties?.url,
      });
    }
    feeds.push({
      id: "usgs-seismic",
      name: "USGS M4.5+ Seismic Feed",
      domain: "Geophysical",
      status: "ok",
      count: features.length,
    });
  } else {
    feeds.push({
      id: "usgs-seismic",
      name: "USGS M4.5+ Seismic Feed",
      domain: "Geophysical",
      status: "error",
      count: 0,
      error: usgsRes.reason instanceof Error ? usgsRes.reason.message : "Failed",
    });
  }

  if (sigmetRes.status === "fulfilled") {
    const sigmets = Array.isArray(sigmetRes.value) ? sigmetRes.value : [];
    const seenSigmet = new Set<string>();
    const highHazard = sigmets
      .filter((s) => s.hazard === "VA" || s.hazard === "TC" || s.hazard === "TURB" || s.hazard === "TS")
      .filter((s) => {
        const key = `${s.icaoId ?? "fir"}|${s.hazard ?? ""}|${s.qualifier ?? ""}|${s.top ?? ""}`;
        if (seenSigmet.has(key)) return false;
        seenSigmet.add(key);
        return true;
      })
      .slice(0, 12);
    for (let i = 0; i < highHazard.length; i++) {
      const s = highHazard[i];
      const pt = s.coords?.[0];
      geophysicalWakes.push({
        id: `sigmet-${s.icaoId ?? "fir"}-${i}`,
        domain: "Airspace SIGMET",
        title: `${s.firName ?? s.icaoId ?? "FIR"} · ${s.hazard ?? "Hazard"}${
          s.qualifier ? ` (${s.qualifier})` : ""
        }`,
        detail: s.top ? `Corridor ceiling FL${Math.round(s.top / 100)}` : "Active FIR advisory",
        lat: pt?.lat,
        lon: pt?.lon,
        severity: s.hazard === "VA" || s.hazard === "TC" ? "High" : "Moderate",
        timestamp: s.issueTime ?? new Date().toISOString(),
      });
    }
    feeds.push({
      id: "aviation-sigmet",
      name: "International Aviation SIGMETs",
      domain: "Airspace Diversions",
      status: "ok",
      count: sigmets.length,
    });
  } else {
    feeds.push({
      id: "aviation-sigmet",
      name: "International Aviation SIGMETs",
      domain: "Airspace Diversions",
      status: "error",
      count: 0,
      error: sigmetRes.reason instanceof Error ? sigmetRes.reason.message : "Failed",
    });
  }

  if (eonetRes.status === "fulfilled") {
    const events = (eonetRes.value.events ?? []).slice(0, 10);
    for (const ev of events) {
      const geom = ev.geometry?.[0];
      const coords = Array.isArray(geom?.coordinates) ? geom.coordinates : undefined;
      const lon = typeof coords?.[0] === "number" ? coords[0] : undefined;
      const lat = typeof coords?.[1] === "number" ? coords[1] : undefined;
      geophysicalWakes.push({
        id: `eonet-${ev.id ?? Math.random()}`,
        domain: "Thermal / Natural",
        title: ev.title ?? "Open EONET Event",
        detail: ev.categories?.map((c) => c.title).filter(Boolean).join(", ") || "Earth observation anomaly",
        lat,
        lon,
        severity: "Info",
        timestamp: geom?.date ?? new Date().toISOString(),
        url: ev.link,
      });
    }
    feeds.push({
      id: "nasa-eonet",
      name: "NASA EONET Earth Observation",
      domain: "Thermal & Plumes",
      status: "ok",
      count: events.length,
    });
  } else {
    feeds.push({
      id: "nasa-eonet",
      name: "NASA EONET Earth Observation",
      domain: "Thermal & Plumes",
      status: "error",
      count: 0,
      error: eonetRes.reason instanceof Error ? eonetRes.reason.message : "Failed",
    });
  }

  if (swpcRes.status === "fulfilled") {
    const alerts = (Array.isArray(swpcRes.value) ? swpcRes.value : []).slice(0, 4);
    for (let i = 0; i < alerts.length; i++) {
      const a = alerts[i];
      const firstMeaningful =
        (a.message ?? "")
          .split(/\r?\n/)
          .map((l) => l.trim())
          .find((l) => l.startsWith("WARNING:") || l.startsWith("WATCH:") || l.startsWith("ALERT:")) ||
        `Space Weather Alert ${a.product_id ?? ""}`;
      geophysicalWakes.push({
        id: `swpc-${a.product_id ?? i}-${i}`,
        domain: "Space Weather",
        title: firstMeaningful,
        detail: "Potential HF/radar propagation or satellite drag impact",
        severity:
          firstMeaningful.startsWith("ALERT:") || firstMeaningful.startsWith("WARNING:")
            ? "High"
            : "Info",
        timestamp: a.issue_datetime
          ? new Date(a.issue_datetime + " UTC").toISOString()
          : new Date().toISOString(),
      });
    }
    feeds.push({
      id: "noaa-swpc",
      name: "NOAA Space Weather Alerts",
      domain: "RF / Radar Blind Spots",
      status: "ok",
      count: alerts.length,
    });
  } else {
    feeds.push({
      id: "noaa-swpc",
      name: "NOAA Space Weather Alerts",
      domain: "RF / Radar Blind Spots",
      status: "error",
      count: 0,
      error: swpcRes.reason instanceof Error ? swpcRes.reason.message : "Failed",
    });
  }

  const wikiPreTremors: WikiPreTremor[] =
    wikiRes.status === "fulfilled" ? wikiRes.value.items : [];
  feeds.push({
    id: "wiki-pretremors",
    name: "Wikimedia 17-Lang Top Views",
    domain: "Attention Pre-Tremors",
    status: wikiRes.status === "fulfilled" && wikiRes.value.ok ? "ok" : "error",
    count: wikiPreTremors.length,
    error:
      wikiRes.status === "fulfilled"
        ? wikiRes.value.error
        : wikiRes.reason instanceof Error
        ? wikiRes.reason.message
        : "Failed",
  });

  const macroVal = macroRes.status === "fulfilled" ? macroRes.value : null;
  const macroIndicators: MacroMarketWake[] = macroVal ? macroVal.items : [];
  feeds.push({
    id: "macro-capital",
    name: "Macro Commodities, Yields, NY Fed & SEC EFTS",
    domain: "Socioeconomic & Capital Flows",
    status: macroVal && macroVal.ok ? "ok" : "error",
    count: macroIndicators.length,
    error:
      macroVal
        ? macroVal.error
        : macroRes.status === "rejected" && macroRes.reason instanceof Error
        ? macroRes.reason.message
        : "Failed",
  });

  const maritimeChokepoints: MaritimeChokepointWake[] =
    marineRes.status === "fulfilled" ? marineRes.value.items : [];
  feeds.push({
    id: "maritime-chokepoints",
    name: "Open-Meteo Maritime Chokepoints",
    domain: "Sea-State & Freight Routes",
    status: marineRes.status === "fulfilled" && marineRes.value.ok ? "ok" : "error",
    count: maritimeChokepoints.length,
    error:
      marineRes.status === "fulfilled"
        ? marineRes.value.error
        : marineRes.reason instanceof Error
        ? marineRes.reason.message
        : "Failed",
  });

  const cyberExploitPulse: CyberExploitPulse | undefined =
    cyberRes.status === "fulfilled" ? cyberRes.value.pulse : undefined;
  feeds.push({
    id: "cisa-kev-cyber",
    name: "CISA KEV + SEC Item 1.05 Cyber",
    domain: "Zero-Day & Material Breaches",
    status: cyberRes.status === "fulfilled" && cyberRes.value.ok ? "ok" : "error",
    count: cyberExploitPulse ? cyberExploitPulse.recent10dKevCount : 0,
    error:
      cyberRes.status === "fulfilled"
        ? cyberRes.value.error
        : cyberRes.reason instanceof Error
        ? cyberRes.reason.message
        : "Failed",
  });

  if (gdeltRes.status === "fulfilled") {
    globalEvents.push(...gdeltRes.value.items);
    feeds.push({
      id: "gdelt-events",
      name: gdeltRes.value.fallback
        ? "Global Unrest Headlines (Google News 24h fallback)"
        : "GDELT Global Events (65 languages)",
      domain: "Unrest & Conflict",
      status: gdeltRes.value.ok ? "ok" : "error",
      count: globalEvents.length,
      error: gdeltRes.value.error,
    });
  } else {
    feeds.push({
      id: "gdelt-events",
      name: "Global Unrest Events (GDELT + fallback)",
      domain: "Unrest & Conflict",
      status: "error",
      count: 0,
      error: gdeltRes.reason instanceof Error ? gdeltRes.reason.message : "Failed",
    });
  }

  if (faaRes.status === "fulfilled") {
    geophysicalWakes.push(...faaRes.value.wakes);
    feeds.push({
      id: "faa-airport-status",
      name: "FAA Airport Status & Delays",
      domain: "Airport Status",
      status: faaRes.value.ok ? "ok" : "error",
      count: faaRes.value.wakes.length,
      error: faaRes.value.error,
    });
  } else {
    feeds.push({
      id: "faa-airport-status",
      name: "FAA Airport Status & Delays",
      domain: "Airport Status",
      status: "error",
      count: 0,
      error: faaRes.reason instanceof Error ? faaRes.reason.message : "Failed",
    });
  }

  const gpsJammingWakes = extractGpsJammingWakes([...rawMilList, ...rawLaddList]);
  feeds.push({
    id: "adsb-ew-jamming",
    name: "ADS-B GNSS / NACp Jamming Sensor",
    domain: "Electronic Warfare",
    status: milRes.status === "fulfilled" || laddRes.status === "fulfilled" ? "ok" : "error",
    count: gpsJammingWakes.length,
  });

  const macroReturnCones = await computeMacroReturnCones(macroIndicators).catch(() => []);

  const combinedAircraft = [...milTracks, ...laddTracks];
  const theaterMap = new Map<
    string,
    { theater: string; count: number; tankers: number; isr: number; ladd: number }
  >();

  let tankersActive = 0;
  let isrActive = 0;
  let airliftActive = 0;
  let emergencySquawks = 0;

  for (const ac of combinedAircraft) {
    if (ac.missionClass === "Tanker / Refueling") tankersActive++;
    if (ac.missionClass === "ISR / Recon / AWACS") isrActive++;
    if (ac.missionClass === "Heavy Airlift") airliftActive++;
    if (ac.squawk === "7700" || ac.squawk === "7600" || ac.squawk === "7500") {
      emergencySquawks++;
    }
    const row = theaterMap.get(ac.theater) ?? {
      theater: ac.theater,
      count: 0,
      tankers: 0,
      isr: 0,
      ladd: 0,
    };
    row.count++;
    if (ac.missionClass === "Tanker / Refueling") row.tankers++;
    if (ac.missionClass === "ISR / Recon / AWACS") row.isr++;
    if (ac.isLadd) row.ladd++;
    theaterMap.set(ac.theater, row);
  }

  const priorityScore = (ac: AircraftWakeTrack): number => {
    let s = 0;
    if (ac.missionClass === "ISR / Recon / AWACS") s += 50;
    if (ac.missionClass === "Tanker / Refueling") s += 40;
    if (ac.missionClass === "Heavy Airlift") s += 30;
    if (ac.missionClass === "Executive / Command") s += 25;
    if (ac.isLadd) s += 15;
    if (ac.theater !== "North America") s += 20;
    return s;
  };

  combinedAircraft.sort((a, b) => priorityScore(b) - priorityScore(a));

  const snapshot: NegativeSpaceSnapshot = {
    fetchedAt: new Date().toISOString(),
    cached: false,
    feeds,
    airspaceSummary: {
      totalMilitary: milTracks.length,
      totalLaddMasked: laddTracks.length,
      tankersActive,
      isrActive,
      airliftActive,
      emergencySquawks,
      gpsJammingCount: gpsJammingWakes.length,
      byTheater: Array.from(theaterMap.values()).sort((a, b) => b.count - a.count),
    },
    aircraftTracks: combinedAircraft.slice(0, 140),
    gpsJammingWakes,
    maritimeChokepoints,
    internetBlackouts: internetBlackouts.slice(0, 40),
    geophysicalWakes: geophysicalWakes.slice(0, 60),
    wikiPreTremors,
    globalEvents: globalEvents.slice(0, 30),
    macroIndicators,
    macroLeadLag: macroVal?.macroLeadLag ?? [],
    macroReturnCones,
    secCorporatePulse: macroVal?.secCorporatePulse,
    cyberExploitPulse,
    liquidityPlumbing: macroVal?.liquidityPlumbing,
  };

  cachedSignals = {
    expiresAt: Date.now() + SIGNALS_CACHE_TTL_MS,
    data: snapshot,
  };

  return snapshot;
}
