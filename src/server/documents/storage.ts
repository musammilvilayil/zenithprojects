import "server-only";
import { createReadStream } from "node:fs";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { randomToken } from "../crypto";
import { env } from "../env";
import { AppError, notFound } from "../errors";
import { recordFailure, recordSuccess } from "../integrations/store";

export interface UploadTarget {
  url: string;
  headers: Record<string, string>;
}

export interface StorageDriver {
  name: "local" | "supabase";
  /** Where the browser sends the file. `route` is this app's own address for it, used when files stay on this computer. */
  uploadTarget(documentId: string, key: string, mimeType: string, route?: string): Promise<UploadTarget>;
  write(key: string, bytes: Uint8Array, mimeType: string): Promise<void>;
  read(key: string): Promise<Uint8Array>;
  stream(key: string): Promise<ReadableStream<Uint8Array>>;
  remove(key: string): Promise<void>;
  test(): Promise<string>;
}

export function newKey(extension: string): string {
  const now = new Date();
  return `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${randomToken(18)}.${extension}`;
}

// ---------------------------------------------------------------- This computer's disk

function localRoot(): string {
  const configured = env.text("STORAGE_DIR");
  return configured ? path.resolve(configured) : path.join(homedir(), ".zenith-business-manager", "storage");
}

function localPath(key: string): string {
  const root = localRoot();
  const full = path.resolve(root, key);
  if (!full.startsWith(root + path.sep)) throw new AppError("That file name is not allowed.", "INVALID");
  return full;
}

const missing = (error: unknown) => (error as { code?: string }).code === "ENOENT";

const local: StorageDriver = {
  name: "local",
  async uploadTarget(documentId, _key, mimeType, route = "/api/uploads") {
    return { url: `${route}/${documentId}`, headers: { "Content-Type": mimeType } };
  },
  async write(key, bytes) {
    const target = localPath(key);
    await mkdir(path.dirname(target), { recursive: true });
    // Written under a temporary name first, so a crash never leaves half a file in place.
    const temporary = `${target}.${randomToken(6)}.tmp`;
    await writeFile(temporary, bytes, { mode: 0o600 });
    await rename(temporary, target);
  },
  async read(key) {
    try {
      return new Uint8Array(await readFile(localPath(key)));
    } catch (error) {
      throw missing(error) ? notFound("The stored file") : error;
    }
  },
  async stream(key) {
    const target = localPath(key);
    try {
      await stat(target);
    } catch (error) {
      throw missing(error) ? notFound("The stored file") : error;
    }
    return Readable.toWeb(createReadStream(target)) as ReadableStream<Uint8Array>;
  },
  async remove(key) {
    await rm(localPath(key), { force: true });
  },
  async test() {
    const key = `health/${randomToken(8)}.txt`;
    await local.write(key, new TextEncoder().encode("ok"), "text/plain");
    await local.remove(key);
    return "Files are saved on this computer.";
  },
};

// ---------------------------------------------------------------- Supabase Storage, private bucket

function supabaseSettings() {
  const url = env.text("SUPABASE_URL")?.replace(/\/+$/, "");
  const key = env.text("SUPABASE_SERVICE_ROLE_KEY");
  const bucket = env.text("SUPABASE_BUCKET") ?? "zenith-private";
  if (!url || !key) throw new AppError("Supabase storage is not set up. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.", "NOT_CONFIGURED");
  return { base: `${url}/storage/v1`, bucket, headers: { Authorization: `Bearer ${key}`, apikey: key } };
}

async function supabaseCall(path: string, init: RequestInit = {}): Promise<Response> {
  const { base, headers } = supabaseSettings();
  const response = await fetch(`${base}${path}`, { ...init, headers: { ...headers, ...init.headers }, signal: AbortSignal.timeout(60_000) });
  if (response.ok) return response;
  if (response.status === 404) throw notFound("The stored file");
  const body = (await response.json().catch(() => ({}))) as { message?: string };
  throw new AppError(`Supabase storage answered ${response.status}: ${body.message ?? "unknown error"}`, "EXTERNAL");
}

const object = (key: string) => {
  const { bucket } = supabaseSettings();
  return `${encodeURIComponent(bucket)}/${key.split("/").map(encodeURIComponent).join("/")}`;
};

const supabase: StorageDriver = {
  name: "supabase",
  async uploadTarget(_documentId, key, mimeType) {
    const response = await supabaseCall(`/object/upload/sign/${object(key)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    const { url } = (await response.json()) as { url: string };
    return { url: `${supabaseSettings().base}${url}`, headers: { "Content-Type": mimeType } };
  },
  async write(key, bytes, mimeType) {
    await supabaseCall(`/object/${object(key)}`, { method: "POST", headers: { "Content-Type": mimeType, "x-upsert": "true" }, body: bytes as BodyInit });
  },
  async read(key) {
    return new Uint8Array(await (await supabaseCall(`/object/authenticated/${object(key)}`)).arrayBuffer());
  },
  async stream(key) {
    return (await supabaseCall(`/object/authenticated/${object(key)}`)).body!;
  },
  async remove(key) {
    try {
      await supabaseCall(`/object/${object(key)}`, { method: "DELETE" });
    } catch (error) {
      if (!(error instanceof AppError && error.code === "NOT_FOUND")) throw error;
    }
  },
  async test() {
    const { bucket } = supabaseSettings();
    const info = (await (await supabaseCall(`/bucket/${encodeURIComponent(bucket)}`)).json()) as { public?: boolean };
    if (info.public) throw new AppError(`The bucket “${bucket}” is public. Make it private in Supabase before using it.`, "EXTERNAL");
    const key = `health/${randomToken(8)}.txt`;
    await supabase.write(key, new TextEncoder().encode("ok"), "text/plain");
    await supabase.remove(key);
    return `Connected to the private bucket “${bucket}”.`;
  },
};

// ----------------------------------------------------------------

/** The driver for new files. Older files keep the driver they were saved with. */
export function currentStorage(): StorageDriver {
  if (env.text("STORAGE_DRIVER") === "supabase") return supabase;
  if (process.env.VERCEL) throw new AppError("File storage is not set up. Vercel has no permanent disk, so set STORAGE_DRIVER=supabase and the Supabase keys.", "NOT_CONFIGURED");
  return local;
}

export function storageFor(driver: string): StorageDriver {
  return driver === "supabase" ? supabase : local;
}

export async function testStorage(): Promise<string> {
  try {
    const message = await currentStorage().test();
    await recordSuccess("storage");
    return message;
  } catch (error) {
    await recordFailure("storage", error instanceof Error ? error.message : "Storage could not be reached.");
    throw error;
  }
}
