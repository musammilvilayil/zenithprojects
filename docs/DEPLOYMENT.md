# Put it online

The app needs a Node.js host, a PostgreSQL database and private file storage. These steps use Vercel and Supabase. They were used for the first deployment on 29 December 2026.

## 1. Database and files (Supabase)

1. Create a project in a region near your users (Mumbai is `ap-south-1`). Use a password with letters and numbers only, and save it.
2. Turn **Enable Data API** off. The app does not use it. With it on, the tables could be read from outside, because they have no row-level rules.
3. Under **Project Settings > API Keys**, copy a secret key (`sb_secret_...`).

On Windows, run this in your own terminal. The project ID is the last part of the project's address in Supabase.

```powershell
powershell -ExecutionPolicy Bypass -File scripts\online-setup.ps1 -Project <project id>
```

It asks for the database password, the partners' names and emails, and the secret key. It creates the tables, both accounts and the private bucket, shows the first passwords once, and copies the Vercel settings to the clipboard. Then paste them in step 2 and go to step 4. Add `-AppUrl https://your-address` if the address is not `https://zenithprojects.vercel.app`, and `-Region` if the project is not in Mumbai.

To do the same by hand, copy two connection strings from **Connect**: the *Transaction pooler* URL for `DATABASE_URL` and the *Session pooler* URL for `DIRECT_DATABASE_URL`. In **Storage**, create a bucket named `zenith-private` and keep it **private**. Then follow every step below.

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

Skip this step if you used the script. Otherwise run these once from this computer, with the production values set in the terminal. Values set in the terminal win over `.env.local`.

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
3. **Settings > Integrations > Cloud storage > Test** succeeds.

## Later updates

Run `npm run db:migrate` against the production database before deploying a version that adds a migration.

## Backups

The free Supabase plan makes no backups, so make your own:

```bash
npm run backup -- --online
```

It copies every record and uploaded file of the live app into a new folder in `~/.zenith-business-manager/backups`, and changes nothing online. It uses the settings in `online.env`, which `scripts/online-setup.ps1` saved. `npm run backup` does the same for the app on this computer. A backup holds client details, so keep it private. Keep a copy of `online.env` too: its `APP_ENCRYPTION_KEY` is needed to read saved integration keys again.

To bring a backup back, make a new, empty database, set `DATABASE_URL` to it, then run `npm run db:migrate` and `npm run backup -- --restore <folder>`. It refuses a database that already has accounts. The files go to the storage in `STORAGE_DRIVER`.

## Running on your own server instead

`npm ci`, `npm run build`, `npm run db:migrate`, then `npm start` behind a reverse proxy with HTTPS. The proxy must set `X-Forwarded-For`. With `STORAGE_DRIVER=local`, set `STORAGE_DIR` to a folder that is backed up. Call the daily job from your own scheduler:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://your-address/api/cron/daily
```
