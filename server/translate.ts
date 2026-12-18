import crypto from "crypto";
import { dataPath, readJsonFile, writeJsonAtomic } from "./config.ts";
import { chatJson } from "./llm.ts";
import type { LanguageCode, WikiPreTremor, WireDispatch } from "./types.ts";

const CACHE_PATH = dataPath("translation-cache.json");
const MAX_CACHE_ENTRIES = 6000;
const GOOGLE_CHUNK_MAX_ITEMS = 4;
const GOOGLE_CHUNK_MAX_ENCODED_CHARS = 1500;
const GOOGLE_CONCURRENCY = 6;
const MYMEMORY_MAX_CHARS = 450;
const MYMEMORY_MAX_FALLBACK_ITEMS = 40;
const LLM_BATCH_SIZE = 24;

const LANG_TO_MYMEMORY: Record<LanguageCode, string> = {
  EN: "en",
  FR: "fr",
  DE: "de",
  ES: "es",
  AR: "ar",
  RU: "ru",
  ZH: "zh-CN",
  JA: "ja",
  KO: "ko",
  TR: "tr",
  HI: "hi",
  ID: "id",
  PT: "pt",
  IT: "it",
  UK: "uk",
  FA: "fa",
  HE: "he",
};

const cache = new Map<string, string>(Object.entries(readJsonFile<Record<string, string>>(CACHE_PATH, {})));
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let llmCooldownUntil = 0;

function hashText(text: string): string {
  return crypto.createHash("sha1").update(text).digest("hex");
}

function schedulePersist() {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    const entries = Array.from(cache.entries()).slice(-MAX_CACHE_ENTRIES);
    writeJsonAtomic(CACHE_PATH, Object.fromEntries(entries));
  }, 1500);
}

function cacheGet(text: string): string | undefined {
  return cache.get(hashText(text));
}

function cacheSet(text: string, translated: string) {
  if (!translated || translated === text) return;
  cache.set(hashText(text), translated);
  schedulePersist();
}

async function runPool<T>(tasks: Array<() => Promise<T>>, concurrency: number): Promise<T[]> {
  const results: T[] = new Array(tasks.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(concurrency, tasks.length) }, async () => {
    while (next < tasks.length) {
      const idx = next++;
      results[idx] = await tasks[idx]();
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * Free Google Translate web endpoint (no key). Accepts several q params per request.
 * Returns translations in the same order as the input texts.
 */
async function translateChunkWithGoogle(texts: string[]): Promise<Array<string | null>> {
  const params = new URLSearchParams({ client: "dict-chrome-ex", sl: "auto", tl: "en" });
  for (const t of texts) params.append("q", t.slice(0, 1800));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(`https://clients5.google.com/translate_a/t?${params.toString()}`, {
      signal: controller.signal,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; HorusLens/1.0)" },
    });
    if (!res.ok) return texts.map(() => null);
    const body = await res.text();
    if (!body.trim().startsWith("[")) return texts.map(() => null);
    const parsed = JSON.parse(body) as unknown;

    const out: Array<string | null> = [];
    if (Array.isArray(parsed) && parsed.length > 0 && typeof parsed[0] === "string") {
      out.push(parsed[0]);
    } else if (Array.isArray(parsed)) {
      for (const entry of parsed) {
        if (Array.isArray(entry) && typeof entry[0] === "string") {
          out.push(entry[0]);
        } else if (typeof entry === "string") {
          out.push(entry);
        } else {
          out.push(null);
        }
      }
    }
    while (out.length < texts.length) out.push(null);
    return out.slice(0, texts.length);
  } catch {
    return texts.map(() => null);
  } finally {
    clearTimeout(timer);
  }
}

async function translateWithGoogle(
  items: Array<{ id: string; text: string; lang: LanguageCode }>
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  // The free endpoint returns empty strings when the URL gets too long, so chunk by size.
  const chunks: Array<Array<{ id: string; text: string; lang: LanguageCode }>> = [];
  let current: Array<{ id: string; text: string; lang: LanguageCode }> = [];
  let currentChars = 0;
  for (const item of items) {
    const cost = encodeURIComponent(item.text.slice(0, 1800)).length + 3;
    if (
      current.length > 0 &&
      (current.length >= GOOGLE_CHUNK_MAX_ITEMS || currentChars + cost > GOOGLE_CHUNK_MAX_ENCODED_CHARS)
    ) {
      chunks.push(current);
      current = [];
      currentChars = 0;
    }
    current.push(item);
    currentChars += cost;
  }
  if (current.length > 0) chunks.push(current);

  const results = await runPool(
    chunks.map((chunk) => async () => {
      const translated = await translateChunkWithGoogle(chunk.map((c) => c.text));
      chunk.forEach((item, idx) => {
        const t = translated[idx]?.trim();
        if (t) out.set(item.id, t);
      });
    }),
    GOOGLE_CONCURRENCY
  );
  void results;
  return out;
}

async function translateWithMyMemory(text: string, lang: LanguageCode): Promise<string | null> {
  const q = text.slice(0, MYMEMORY_MAX_CHARS);
  if (!q.trim()) return null;
  const params = new URLSearchParams({
    q,
    langpair: `${LANG_TO_MYMEMORY[lang]}|en`,
  });
  const email = process.env.MYMEMORY_EMAIL?.trim();
  if (email) params.set("de", email);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    const res = await fetch(`https://api.mymemory.translated.net/get?${params.toString()}`, {
      signal: controller.signal,
      headers: { "User-Agent": "HorusLens/1.0 (osint@horuslens.org)" },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      responseStatus?: number | string;
      responseData?: { translatedText?: string };
    };
    const translated = data.responseData?.translatedText?.trim();
    if (!translated) return null;
    if (/MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(translated)) return null;
    if (Number(data.responseStatus) !== 200) return null;
    return translated;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function translateWithLlm(
  items: Array<{ id: string; text: string; lang: LanguageCode }>
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (items.length === 0 || Date.now() < llmCooldownUntil) return out;

  for (let i = 0; i < items.length; i += LLM_BATCH_SIZE) {
    const chunk = items.slice(i, i + LLM_BATCH_SIZE);
    try {
      const result = await chatJson<{ translations: Array<{ id: string; text: string }> }>({
        system:
          "You are a precise news translator. Translate each item into clear, natural English. " +
          "Keep proper nouns, numbers, tickers, and place names accurate. Do not add commentary. " +
          "Return one output item for every input id, with the same id.",
        user: JSON.stringify(
          chunk.map((c) => ({ id: c.id, language: c.lang, text: c.text.slice(0, 600) }))
        ),
        schemaName: "translations",
        schema: {
          type: "object",
          properties: {
            translations: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  id: { type: "string" },
                  text: { type: "string" },
                },
                required: ["id", "text"],
                additionalProperties: false,
              },
            },
          },
          required: ["translations"],
          additionalProperties: false,
        },
        temperature: 0,
        timeoutMs: 90_000,
      });

      for (const t of result.translations ?? []) {
        if (t.id && typeof t.text === "string" && t.text.trim()) {
          out.set(t.id, t.text.trim());
        }
      }
    } catch (err) {
      llmCooldownUntil = Date.now() + 5 * 60 * 1000;
      console.warn(
        "LLM translation warning:",
        err instanceof Error ? err.message.slice(0, 200) : err
      );
      break;
    }
  }
  return out;
}

/**
 * Translate a list of texts into English. Uses cached results first, then the free
 * Google Translate endpoint, then MyMemory, then the LLM as a last resort. Never throws.
 */
export async function translateTexts(
  items: Array<{ id: string; text: string; lang: LanguageCode }>
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const misses: Array<{ id: string; text: string; lang: LanguageCode }> = [];

  for (const item of items) {
    if (!item.text.trim()) continue;
    if (item.lang === "EN") {
      result.set(item.id, item.text);
      continue;
    }
    const cached = cacheGet(item.text);
    if (cached) {
      result.set(item.id, cached);
    } else {
      misses.push(item);
    }
  }

  if (misses.length === 0) return result;

  // 1) Google Translate free endpoint (batched)
  const googleResults = await translateWithGoogle(misses);
  const remainingAfterGoogle: Array<{ id: string; text: string; lang: LanguageCode }> = [];
  for (const m of misses) {
    const t = googleResults.get(m.id);
    if (t) {
      result.set(m.id, t);
      cacheSet(m.text, t);
    } else {
      remainingAfterGoogle.push(m);
    }
  }

  // 2) MyMemory free API (per item, parallel). Cap the fallback work so a bad
  // Google batch cannot stall the wire snapshot for minutes.
  if (remainingAfterGoogle.length > 0) {
    const fallbackBatch = remainingAfterGoogle.slice(0, MYMEMORY_MAX_FALLBACK_ITEMS);
    const fallback = await runPool(
      fallbackBatch.map((m) => async () => {
        const t = await translateWithMyMemory(m.text, m.lang);
        return { m, t };
      }),
      4
    );
    for (const { m, t } of fallback) {
      if (t) {
        result.set(m.id, t);
        cacheSet(m.text, t);
      }
    }
  }

  // 3) LLM batch translation for a small remainder only (keeps latency bounded)
  const stillMissing = misses.filter((m) => !result.has(m.id)).slice(0, 16);
  if (stillMissing.length > 0) {
    const llmResults = await translateWithLlm(stillMissing);
    for (const m of stillMissing) {
      const t = llmResults.get(m.id);
      if (t) {
        result.set(m.id, t);
        cacheSet(m.text, t);
      }
    }
  }

  return result;
}

export async function translateDispatches(dispatches: WireDispatch[]): Promise<void> {
  const nonEn = dispatches.filter((d) => d.language !== "EN");
  if (nonEn.length === 0) return;

  const items: Array<{ id: string; text: string; lang: LanguageCode }> = [];
  for (const d of nonEn) {
    items.push({ id: `${d.id}::title`, text: d.title, lang: d.language });
    if (d.summary) items.push({ id: `${d.id}::summary`, text: d.summary, lang: d.language });
  }

  const translated = await translateTexts(items);
  for (const d of dispatches) {
    if (d.language === "EN") {
      d.titleEn = d.title;
      d.summaryEn = d.summary;
      d.translated = false;
      continue;
    }
    const tTitle = translated.get(`${d.id}::title`);
    const tSummary = translated.get(`${d.id}::summary`);
    d.titleEn = tTitle || d.title;
    d.summaryEn = tSummary || d.summary;
    d.translated = Boolean(tTitle);
  }
}

export async function translateWikiPreTremors(items: WikiPreTremor[]): Promise<void> {
  const nonEn = items.filter((w) => w.language !== "EN");
  if (nonEn.length === 0) return;

  const translated = await translateTexts(
    nonEn.map((w) => ({ id: `${w.project}::${w.article}`, text: w.article, lang: w.language }))
  );
  for (const w of items) {
    if (w.language === "EN") {
      w.articleEn = w.article;
      continue;
    }
    w.articleEn = translated.get(`${w.project}::${w.article}`) || w.article;
  }
}
