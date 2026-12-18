import fs from "fs";
import path from "path";

export const DATA_DIR = path.resolve(
  process.env.HORUS_DATA_DIR || path.join(process.cwd(), "data")
);

export function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function dataPath(fileName: string): string {
  return path.join(DATA_DIR, fileName);
}

export function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, "utf-8")) as T;
  } catch {
    return fallback;
  }
}

export function writeJsonAtomic(filePath: string, data: unknown): void {
  try {
    ensureDataDir();
    const tmp = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data), "utf-8");
    fs.renameSync(tmp, filePath);
  } catch (err) {
    console.warn(
      `Failed to write ${path.basename(filePath)}:`,
      err instanceof Error ? err.message : err
    );
  }
}
