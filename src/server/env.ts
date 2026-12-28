import "server-only";

function text(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

export const env = {
  get databaseUrl(): string {
    const url = text("DATABASE_URL");
    if (!url) throw new Error("DATABASE_URL is not set. Run `npm run setup`, or see .env.example.");
    return url;
  },
  get poolMax(): number {
    return Number(text("DATABASE_POOL_MAX") ?? 5) || 5;
  },
  get appUrl(): string {
    return (text("APP_URL") ?? "http://localhost:3100").replace(/\/+$/, "");
  },
  get encryptionKey(): string | undefined {
    return text("APP_ENCRYPTION_KEY");
  },
  get cronSecret(): string | undefined {
    return text("CRON_SECRET");
  },
  get uploadMaxBytes(): number {
    return (Number(text("UPLOAD_MAX_MB") ?? 25) || 25) * 1024 * 1024;
  },
  get isProduction(): boolean {
    return process.env.NODE_ENV === "production";
  },
  text,
};
