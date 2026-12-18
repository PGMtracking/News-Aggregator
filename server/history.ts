import type {
  GeophysicalWake,
  HistoricalBackfillSnapshot,
  HistoricalEventItem,
  LanguageCode,
  RecurringOutageEntity,
  WikiAccelerationSignal,
} from "./types.ts";

const FETCH_TIMEOUT_MS = 8000;

async function fetchJson<T>(url: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "HorusLens/1.0 (https://github.com/horus-lens)" },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

const CROSS_LINGUAL_MAP: Array<[RegExp, string]> = [
  // Japanese (JA)
  [/日本銀行|日銀/g, " boj bank japan "],
  [/円安|円高|為替|ドル円/g, " yen currency fx japan "],
  [/利上げ|金利|国債|イールド/g, " rate bond yield liquidity japan "],
  [/半導体|輸出規制/g, " semiconductor export tariff japan "],
  [/原油|エネルギー|lng/gi, " oil crude lng energy "],
  // Chinese (ZH)
  [/央行|人民銀行|人民币|匯率|汇率/g, " centralbank yuan currency fx china "],
  [/關稅|关税|貿易|出口|進口|制裁/g, " tariff trade export import sanctions china "],
  [/半導體|芯片|稀土/g, " semiconductor chip rareearth china "],
  [/台海|台灣|南海|演習/g, " taiwan strait exercise south china sea "],
  [/航運|港口|集裝箱|紅海/g, " shipping port container red sea "],
  // Russian (RU)
  [/цб|банк россии|ставк|рубл/gi, " centralbank rate ruble currency russia "],
  [/нефт|газ|энерг|спг|трубопровод/gi, " oil crude gas lng pipeline russia "],
  [/санкц|тариф|экспорт|зерн|порт/gi, " sanctions tariff export grain port black sea russia "],
  [/бпла|удар|черн\w*\s+мор|балтик/gi, " drone strike black sea baltic "],
  // Arabic (AR)
  [/النفط|خام|أوبك|الطاقة/g, " oil crude opec energy "],
  [/مضيق هرمز|إيران|الخليج/g, " hormuz iran gulf tanker "],
  [/البحر الأحمر|الحوثي|السويس|عدن/g, " red sea houthi suez yemen "],
  [/البنك المركزي|الفائدة|التضخم|الدولار|العملة/g, " centralbank rate inflation dollar currency "],
  [/ناقلة|شحن|ميناء|كابل/g, " tanker shipping port cable "],
  // German / French / Spanish (DE / FR / ES)
  [/ezb|bce|zinsen|taux|tipos de interés|banque centrale|banco central/gi, " ecb rate centralbank bond "],
  [/öl|petróleo|pétrole|erdgas|gaz|énergie|energía/gi, " oil crude gas energy "],
  [/lieferkette|fracht|hafen|schiff|flete|puerto|navire/gi, " freight port ship maritime shipping "],
  [/zölle|aranceles|droits de douane|sanktionen/gi, " tariff customs sanctions "],
];

export function normalizeCrossLingualText(text: string): string {
  let enriched = text;
  for (const [pattern, expansion] of CROSS_LINGUAL_MAP) {
    if (pattern.test(enriched)) {
      enriched += expansion;
    }
  }
  return enriched;
}

export function inferCorridorFromText(text: string): string {
  const t = normalizeCrossLingualText(text).toLowerCase();
  if (
    /iran|hormuz|red sea|yemen|houthi|israel|gaza|lebanon|syria|iraq|djibouti|suez|saudi|qatar/.test(
      t
    )
  ) {
    return "MENA / Levant / Red Sea";
  }
  if (/ukraine|russia|crimea|black sea|baltic|nato|germany|romania|poland|belarus|moldova|ecb|euro/.test(t)) {
    return "Europe / Baltic / Black Sea";
  }
  if (/japan|china|taiwan|korea|philippines|south china|yen|boj|indo-pacific|yuan/.test(t)) {
    return "Indo-Pacific / WestPac";
  }
  if (/venezuela|mexico|brazil|colombia|panama|cuba|caribbean|argentina/.test(t)) {
    return "Latin America / Caribbean";
  }
  if (/united states|congress|trump|fed|federal reserve|tariff|u\.s\.|pentagon|sanction|sec 8-k|treasury|sofr/.test(t)) {
    return "North America / Sovereign Policy";
  }
  return "Global / Cross-Regional";
}

function cleanWikitextLine(line: string): string {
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

function formatWikiCurrentEventsPage(date: Date): { page: string; spacedTitle: string; isoDate: string } {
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
  const y = date.getUTCFullYear();
  const m = months[date.getUTCMonth()];
  const d = date.getUTCDate();
  const isoDate = date.toISOString().slice(0, 10);
  return {
    page: `Portal:Current_events/${y}_${m}_${d}`,
    spacedTitle: `Portal:Current events/${y} ${m} ${d}`,
    isoDate,
  };
}

async function fetchHistoricalWorldEvents(daysBack: number): Promise<HistoricalEventItem[]> {
  const entries: Array<{ page: string; spacedTitle: string; isoDate: string }> = [];
  for (let i = 1; i <= Math.min(daysBack, 14); i++) {
    entries.push(formatWikiCurrentEventsPage(new Date(Date.now() - i * 86400000)));
  }

  const titleToIso = new Map<string, string>();
  for (const e of entries) {
    titleToIso.set(e.page, e.isoDate);
    titleToIso.set(e.spacedTitle, e.isoDate);
  }

  const titlesParam = entries.map((e) => e.page).join("|");
  const url = `https://en.wikipedia.org/w/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&format=json&titles=${encodeURIComponent(
    titlesParam
  )}`;

  const data = await fetchJson<{
    query?: {
      pages?: Record<
        string,
        {
          title?: string;
          revisions?: Array<{
            slots?: { main?: { "*"?: string } };
          }>;
        }
      >;
    };
  }>(url);

  const allItems: HistoricalEventItem[] = [];
  const pages = Object.values(data.query?.pages ?? {});

  for (const p of pages) {
    const isoDate = (p.title && titleToIso.get(p.title)) || "";
    const raw = p.revisions?.[0]?.slots?.main?.["*"];
    if (!isoDate || !raw) continue;

    let currentCat = "General";
    const lines = raw.split(/\r?\n/);
    let idx = 0;

    for (const rawLine of lines) {
      const catMatch = rawLine.match(/^'''([^']+)'''\s*$/);
      if (catMatch?.[1]) {
        currentCat = catMatch[1].trim();
        continue;
      }

      if (/^\*{2,}\s*/.test(rawLine)) {
        const sourceMatch = rawLine.match(/\(([^()]{2,40})\)\s*$/);
        const cleaned = cleanWikitextLine(rawLine);
        if (cleaned.length < 40) continue;
        // Skip topic-header nodes without full sentence context
        if (!cleaned.includes(".") && cleaned.length < 65) continue;

        allItems.push({
          id: `hist-${isoDate}-${idx++}`,
          date: isoDate,
          category: currentCat,
          corridor: inferCorridorFromText(cleaned),
          summary: cleaned.slice(0, 320),
          sourceLabel: sourceMatch?.[1]?.replace(/'''?/g, "").trim(),
        });
      }
    }
  }

  allItems.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return allItems.slice(0, 140);
}

async function fetchIoda7DayRecurring(): Promise<RecurringOutageEntity[]> {
  const now = Math.floor(Date.now() / 1000);
  const from = now - 7 * 86400;
  const url = `https://api.ioda.inetintel.cc.gatech.edu/v2/outages/alerts?from=${from}&until=${now}&limit=500`;

  const res = await fetchJson<{
    data?: Array<{
      datasource?: string;
      entity?: { code?: string; name?: string; type?: string };
      time?: number;
      level?: string;
      value?: number;
      historyValue?: number;
    }>;
  }>(url);

  const byEntity = new Map<
    string,
    {
      entityCode: string;
      entityName: string;
      hitCount: number;
      maxDropPercent: number;
      datasources: Set<string>;
      lastTs: number;
    }
  >();

  for (const a of res.data ?? []) {
    if (a.level !== "critical" && a.level !== "warning") continue;
    const code = a.entity?.code ?? "";
    const name = a.entity?.name ?? code;
    const val = Number(a.value ?? 0);
    const hist = Number(a.historyValue ?? 0);
    if (!code || hist <= 0 || val >= hist) continue;
    const drop = Math.round(((hist - val) / hist) * 100);
    if (drop < 15) continue;

    const prev = byEntity.get(code) ?? {
      entityCode: code,
      entityName: name,
      hitCount: 0,
      maxDropPercent: 0,
      datasources: new Set<string>(),
      lastTs: 0,
    };
    prev.hitCount += 1;
    if (drop > prev.maxDropPercent) prev.maxDropPercent = drop;
    if (a.datasource) prev.datasources.add(a.datasource);
    if (a.time && a.time > prev.lastTs) prev.lastTs = a.time;
    byEntity.set(code, prev);
  }

  return Array.from(byEntity.values())
    .sort((a, b) => b.hitCount - a.hitCount || b.maxDropPercent - a.maxDropPercent)
    .slice(0, 25)
    .map((e) => ({
      entityCode: e.entityCode,
      entityName: e.entityName,
      hitCount: e.hitCount,
      maxDropPercent: e.maxDropPercent,
      datasources: Array.from(e.datasources),
      lastSeen: e.lastTs ? new Date(e.lastTs * 1000).toISOString() : new Date().toISOString(),
    }));
}

async function fetchUsgs30DaySeismic(): Promise<GeophysicalWake[]> {
  const start = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const url = `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&starttime=${start}&minmagnitude=5.0&limit=40`;

  const res = await fetchJson<{
    features?: Array<{
      id?: string;
      properties?: { mag?: number; place?: string; time?: number; url?: string; tsunami?: number };
      geometry?: { coordinates?: [number, number, number] };
    }>;
  }>(url);

  return (res.features ?? []).map((f) => {
    const mag = f.properties?.mag ?? 0;
    const depth = f.geometry?.coordinates?.[2] ?? 0;
    return {
      id: `usgs30-${f.id ?? Math.random()}`,
      domain: "Seismic" as const,
      title: `M${mag.toFixed(1)} · ${f.properties?.place ?? "Unknown"}`,
      detail: `Depth ${depth.toFixed(1)} km${f.properties?.tsunami ? " · Tsunami watch" : ""}`,
      lon: f.geometry?.coordinates?.[0],
      lat: f.geometry?.coordinates?.[1],
      severity: mag >= 6.0 ? "High" : "Moderate",
      timestamp: f.properties?.time
        ? new Date(f.properties.time).toISOString()
        : new Date().toISOString(),
      url: f.properties?.url,
    };
  });
}

const WIKI_IGNORE_RE =
  /^(Main_Page|Special:|Wikipedia:|Portal:|File:|Help:|Template:|Category:|الصفحة_الرئيسية|Заглавная_страница|Служебная:|メインページ|特別:|首页|YouTube|Google|ChatGPT|Pornhub|XVideos)/i;

async function fetchWiki7DayAcceleration(): Promise<WikiAccelerationSignal[]> {
  const langs: Array<{ host: string; code: LanguageCode }> = [
    { host: "ar.wikipedia", code: "AR" },
    { host: "ru.wikipedia", code: "RU" },
    { host: "zh.wikipedia", code: "ZH" },
    { host: "ja.wikipedia", code: "JA" },
    { host: "en.wikipedia", code: "EN" },
  ];

  const days: string[] = [];
  for (let i = 1; i <= 7; i++) {
    days.push(new Date(Date.now() - i * 86400000).toISOString().slice(0, 10).replace(/-/g, "/"));
  }

  const accMap = new Map<
    string,
    {
      article: string;
      language: LanguageCode;
      daysInTop: number;
      peakViews: number;
      latestViews: number;
      url: string;
    }
  >();

  await Promise.all(
    langs.map(async (lang) => {
      for (let dIdx = 0; dIdx < days.length; dIdx++) {
        try {
          const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/top/${lang.host}/all-access/${days[dIdx]}`;
          const res = await fetchJson<{
            items?: Array<{ articles?: Array<{ article: string; views: number }> }>;
          }>(url);
          const list = (res.items?.[0]?.articles ?? [])
            .filter((a) => a.article && !WIKI_IGNORE_RE.test(a.article) && !a.article.includes(":"))
            .slice(0, 15);

          for (const a of list) {
            const key = `${lang.code}::${a.article}`;
            const cur = accMap.get(key) ?? {
              article: a.article.replace(/_/g, " "),
              language: lang.code,
              daysInTop: 0,
              peakViews: 0,
              latestViews: 0,
              url: `https://${lang.host}.org/wiki/${encodeURIComponent(a.article)}`,
            };
            cur.daysInTop += 1;
            if (a.views > cur.peakViews) cur.peakViews = a.views;
            if (dIdx === 0 || cur.latestViews === 0) cur.latestViews = a.views;
            accMap.set(key, cur);
          }
        } catch {
          // Skip missing UTC day
        }
      }
    })
  );

  return Array.from(accMap.values())
    .filter((w) => w.daysInTop >= 2)
    .sort((a, b) => b.daysInTop - a.daysInTop || b.peakViews - a.peakViews)
    .slice(0, 30);
}

export async function fetchHistoricalBackfill(
  daysBack = 10
): Promise<HistoricalBackfillSnapshot> {
  const [eventsRes, iodaRes, usgsRes, wikiRes] = await Promise.allSettled([
    fetchHistoricalWorldEvents(daysBack),
    fetchIoda7DayRecurring(),
    fetchUsgs30DaySeismic(),
    fetchWiki7DayAcceleration(),
  ]);

  return {
    fetchedAt: new Date().toISOString(),
    daysCovered: daysBack,
    worldEvents: eventsRes.status === "fulfilled" ? eventsRes.value : [],
    recurringBlackouts: iodaRes.status === "fulfilled" ? iodaRes.value : [],
    seismic30d: usgsRes.status === "fulfilled" ? usgsRes.value : [],
    wikiAccelerations: wikiRes.status === "fulfilled" ? wikiRes.value : [],
  };
}
