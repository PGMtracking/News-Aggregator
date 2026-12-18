import { XMLParser } from "fast-xml-parser";
import { WIRE_SOURCES } from "./sources.ts";
import { translateDispatches } from "./translate.ts";
import type {
  BureauFetchStatus,
  WireDispatch,
  WireSnapshot,
  WireSourceConfig,
} from "./types.ts";

const CACHE_TTL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 9000;
const MAX_ITEMS_PER_SOURCE = 8;
const DEFAULT_MAX_AGE_DAYS = 7;

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  parseTagValue: false,
  trimValues: true,
  processEntities: true,
});

let cachedSnapshot: { expiresAt: number; data: WireSnapshot } | null = null;
let inFlight: Promise<WireSnapshot> | null = null;

function asArray<T>(value: T | T[] | undefined | null): T[] {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

function textOf(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  if (value && typeof value === "object") {
    const rec = value as Record<string, unknown>;
    if ("#text" in rec) return String(rec["#text"] ?? "");
  }
  return "";
}

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function safeHttpUrl(raw: string, fallback: string): string {
  try {
    const url = new URL(raw.trim());
    if (url.protocol === "http:" || url.protocol === "https:") return url.toString();
  } catch {
    // fall through
  }
  return fallback;
}

function extractAtomLink(entry: Record<string, unknown>, fallback: string): string {
  const links = asArray(entry.link);
  let best = "";
  for (const link of links) {
    if (typeof link === "string") {
      if (!best) best = link;
      continue;
    }
    if (link && typeof link === "object") {
      const rec = link as Record<string, unknown>;
      const href = typeof rec["@_href"] === "string" ? rec["@_href"] : "";
      if (!href) continue;
      const rel = typeof rec["@_rel"] === "string" ? rec["@_rel"] : "alternate";
      if (rel === "alternate") return safeHttpUrl(href, fallback);
      if (!best) best = href;
    }
  }
  if (best) return safeHttpUrl(best, fallback);
  const guid = textOf(entry.guid);
  return safeHttpUrl(guid, fallback);
}

export function parseFeedXml(xml: string, source: WireSourceConfig): WireDispatch[] {
  let parsed: Record<string, unknown>;
  try {
    parsed = xmlParser.parse(xml) as Record<string, unknown>;
  } catch {
    return [];
  }

  const rss = parsed.rss as { channel?: Record<string, unknown> } | undefined;
  const feed = parsed.feed as Record<string, unknown> | undefined;
  const rawItems = rss?.channel?.item ? asArray(rss.channel.item) : asArray(feed?.entry);
  const limit = source.sector === "Filings" ? 16 : MAX_ITEMS_PER_SOURCE;
  const blocks = rawItems.slice(0, limit);

  const items: WireDispatch[] = [];
  for (let idx = 0; idx < blocks.length; idx++) {
    const block = blocks[idx];
    if (!block || typeof block !== "object") continue;
    const rec = block as Record<string, unknown>;

    let title = stripTags(textOf(rec.title));
    if (!title) continue;

    const rawDesc = stripTags(
      textOf(rec.description) ||
        textOf(rec.summary) ||
        textOf(rec["content:encoded"]) ||
        textOf(rec.content)
    );

    if (source.sector === "Filings" && rawDesc) {
      const itemCodes = Array.from(
        new Set(Array.from(rawDesc.matchAll(/\bItem\s+(\d+\.\d+)\b/gi)).map((m) => m[1]))
      );
      if (itemCodes.length > 0 && !title.includes("Item ")) {
        title = `[Items ${itemCodes.join(", ")}] ${title}`;
      }
    }

    const summary = rawDesc.slice(0, 260);
    const link = extractAtomLink(rec, source.url);
    const rawDate =
      textOf(rec.pubDate) || textOf(rec.published) || textOf(rec.updated) || textOf(rec["dc:date"]);

    let publishedAt = new Date().toISOString();
    if (rawDate) {
      const parsedDate = Date.parse(rawDate);
      if (!Number.isNaN(parsedDate)) {
        publishedAt = new Date(parsedDate).toISOString();
      }
    }

    items.push({
      id: `${source.id}-${idx}-${Buffer.from(title).toString("base64").slice(0, 10)}`,
      sourceId: source.id,
      sourceName: source.name,
      language: source.language,
      languageLabel: source.languageLabel,
      region: source.region,
      sector: source.sector,
      title,
      summary,
      link,
      publishedAt,
    });
  }

  return items;
}

export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Dedupe again after translation, so the same story from two language bureaus
 * collapses to one item once its English title is known.
 */
export function dedupeTranslatedDispatches(dispatches: WireDispatch[]): WireDispatch[] {
  const sorted = [...dispatches].sort(
    (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
  );
  const seen = new Set<string>();
  const kept: WireDispatch[] = [];
  for (const d of sorted) {
    const norm = normalizeTitle(d.titleEn?.trim() || d.title);
    if (norm && seen.has(norm)) continue;
    if (norm) seen.add(norm);
    kept.push(d);
  }
  return kept;
}

export function dedupeAndFilterDispatches(
  dispatches: WireDispatch[],
  maxAgeDays = DEFAULT_MAX_AGE_DAYS,
  nowMs = Date.now()
): WireDispatch[] {
  const cutoff = nowMs - maxAgeDays * 86400000;
  const sorted = [...dispatches].sort(
    (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
  );

  const seenTitles = new Set<string>();
  const seenLinks = new Set<string>();
  const kept: WireDispatch[] = [];

  for (const d of sorted) {
    const ts = Date.parse(d.publishedAt);
    if (!Number.isNaN(ts) && ts < cutoff) continue;

    const normTitle = normalizeTitle(d.title);
    const normLink = d.link.split("#")[0].trim().toLowerCase();
    if (normTitle && seenTitles.has(normTitle)) continue;
    if (normLink && seenLinks.has(normLink)) continue;

    if (normTitle) seenTitles.add(normTitle);
    if (normLink) seenLinks.add(normLink);
    kept.push(d);
  }

  return kept;
}

async function fetchSingleSource(source: WireSourceConfig): Promise<{
  status: BureauFetchStatus;
  dispatches: WireDispatch[];
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(source.url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "HorusLens/1.0 (osint@horuslens.org)",
        Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*;q=0.8",
      },
    });

    if (!res.ok) {
      return {
        status: {
          sourceId: source.id,
          sourceName: source.name,
          language: source.language,
          region: source.region,
          sector: source.sector,
          status: "error",
          itemCount: 0,
          error: `HTTP ${res.status}`,
        },
        dispatches: [],
      };
    }

    let dispatches: WireDispatch[];
    if (source.format === "federalregister") {
      const data = (await res.json()) as {
        results?: Array<{
          title?: string;
          abstract?: string;
          publication_date?: string;
          html_url?: string;
          document_number?: string;
        }>;
      };
      dispatches = (data.results ?? []).slice(0, MAX_ITEMS_PER_SOURCE).flatMap((doc, idx) => {
        const title = stripTags(doc.title ?? "");
        if (!title) return [];
        const parsedDate = doc.publication_date ? Date.parse(doc.publication_date) : NaN;
        return [
          {
            id: `${source.id}-${doc.document_number ?? idx}`,
            sourceId: source.id,
            sourceName: source.name,
            language: source.language,
            languageLabel: source.languageLabel,
            region: source.region,
            sector: source.sector,
            title,
            summary: stripTags(doc.abstract ?? "").slice(0, 260),
            link: safeHttpUrl(doc.html_url ?? "", source.url),
            publishedAt: Number.isNaN(parsedDate)
              ? new Date().toISOString()
              : new Date(parsedDate).toISOString(),
          },
        ];
      });
    } else {
      const xml = await res.text();
      dispatches = parseFeedXml(xml, source);
    }

    return {
      status: {
        sourceId: source.id,
        sourceName: source.name,
        language: source.language,
        region: source.region,
        sector: source.sector,
        status: dispatches.length > 0 ? "ok" : "error",
        itemCount: dispatches.length,
        error: dispatches.length === 0 ? "No parseable entries" : undefined,
      },
      dispatches,
    };
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === "AbortError"
          ? "Timeout"
          : err.message
        : "Fetch failed";

    return {
      status: {
        sourceId: source.id,
        sourceName: source.name,
        language: source.language,
        region: source.region,
        sector: source.sector,
        status: "error",
        itemCount: 0,
        error: message,
      },
      dispatches: [],
    };
  } finally {
    clearTimeout(timer);
  }
}

async function buildSnapshot(): Promise<WireSnapshot> {
  const results = await Promise.all(WIRE_SOURCES.map(fetchSingleSource));

  const rawDispatches: WireDispatch[] = [];
  const bureaus: BureauFetchStatus[] = [];

  for (const r of results) {
    bureaus.push(r.status);
    rawDispatches.push(...r.dispatches);
  }

  const maxAgeDays = Math.max(
    1,
    Number(process.env.WIRE_MAX_AGE_DAYS) || DEFAULT_MAX_AGE_DAYS
  );
  const dispatches = dedupeAndFilterDispatches(rawDispatches, maxAgeDays);

  // Normalize non-English headlines and summaries to English (cached, free).
  await translateDispatches(dispatches).catch((err) =>
    console.warn("Translation warning:", err instanceof Error ? err.message : err)
  );

  // Collapse the same story across bureaus now that English titles are known.
  const postDedupe = dedupeTranslatedDispatches(dispatches);
  if (postDedupe.length !== dispatches.length) {
    dispatches.splice(0, dispatches.length, ...postDedupe);
  }

  // If some items missed translation (rate limit or timeout), retry shortly in the
  // background and update the cached snapshot objects in place.
  if (dispatches.some((d) => d.language !== "EN" && !d.translated)) {
    setTimeout(async () => {
      const missing = dispatches.filter((d) => d.language !== "EN" && !d.translated);
      if (missing.length === 0) return;
      await translateDispatches(missing).catch(() => undefined);
    }, 1500);
  }

  return {
    fetchedAt: new Date().toISOString(),
    cached: false,
    dispatches,
    bureaus,
  };
}

export async function getMultilingualWireSnapshot(
  forceRefresh = false
): Promise<WireSnapshot> {
  if (!forceRefresh && cachedSnapshot && Date.now() < cachedSnapshot.expiresAt) {
    return {
      ...cachedSnapshot.data,
      cached: true,
    };
  }

  if (inFlight) {
    const snapshot = await inFlight;
    return { ...snapshot, cached: !forceRefresh };
  }

  inFlight = buildSnapshot();
  try {
    const snapshot = await inFlight;
    cachedSnapshot = {
      expiresAt: Date.now() + CACHE_TTL_MS,
      data: snapshot,
    };
    return snapshot;
  } finally {
    inFlight = null;
  }
}
