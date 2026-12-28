# Put it online

The app needs a Node.js host, a PostgreSQL database and private file storage. These steps use Vercel and Supabase. Nothing has been deployed yet.

## 1. Database and files (Supabase)

1. Create a project in a region near your users (Mumbai is `ap-south-1`).
2. Copy two connection strings from **Connect**: the *Transaction pooler* URL for `DATABASE_URL` and the *Session pooler* or direct URL for `DIRECT_DATABASE_URL`.
3. In **Storage**, create a bucket named `zenith-private` and keep it **private**.
4. Copy the project URL and the service role key.

The app has its own sign-in. Supabase Auth is not used, and the service role key stays on the server.

## 2. Settings

Set these for the Production environment in Vercel, under Project > Settings > Environment Variables. [.env.example](../.env.example) explains each one.

| Name | Value |
| --- | --- |
| `DATABASE_URL` | Transaction pooler URL |
| `APP_URL` | The public address, such as `https://manager.example.com`, without a slash at the end |
| `APP_ENCRYPTION_KEY` | 32 random bytes in base64 (command below) |
| `CRON_SECRET` | Any long random text |
| `STORAGE_DRIVER` | `supabase` |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET` | From step 1 |

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Keep a copy of `APP_ENCRYPTION_KEY` somewhere safe. Without it, tokens saved on the Integrations page cannot be read and must be entered again.

Use different keys from the ones in `.env.local`, and never commit that file.

## 3. Create the tables and accounts

Run these once from this computer, with the production values set in the terminal. Values set in the terminal win over `.env.local`.

```powershell
$env:DATABASE_URL = "..."
$env:DIRECT_DATABASE_URL = "..."
$env:PARTNER1_NAME = "..."; $env:PARTNER1_EMAIL = "..."; $env:PARTNER1_PASSWORD = "..."
$env:PARTNER2_NAME = "..."; $env:PARTNER2_EMAIL = "..."; $env:PARTNER2_PASSWORD = "..."
npm run db:migrate
npm run db:seed
```

Close that terminal afterwards. The partner passwords are temporary: each partner must change theirs at the first sign-in.

## 4. Deploy

Import the repository in Vercel, or run `npx vercel --prod`. No build settings are needed. `vercel.json` sets the Mumbai region and a daily job at 7:00 am India time for reminders and overdue notices.

Then check:

1. `https://your-address/api/health` answers `{"status":"ok"}`.
2. Both partners can sign in.
3. **Integrations > Cloud storage > Test connection** succeeds.

## Later updates

Run `npm run db:migrate` against the production database before deploying a version that adds a migration.

## Backups

Turn on daily backups in Supabase, or run `pg_dump` against `DIRECT_DATABASE_URL`. Uploaded files are in the bucket and need their own copy. On this computer, the database is in `~/.zenith-business-manager/pgdata`; stop it before copying the folder.

## Running on your own server instead

`npm ci`, `npm run build`, `npm run db:migrate`, then `npm start` behind a reverse proxy with HTTPS. The proxy must set `X-Forwarded-For`. With `STORAGE_DRIVER=local`, set `STORAGE_DIR` to a folder that is backed up. Call the daily job from your own scheduler:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://your-address/api/cron/daily
```
