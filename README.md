# Zenith Business Manager

The private system Zenith Softworks uses to run its project business: enquiries, WhatsApp review, clients, colleges, referrals, projects, tasks, money, partner shares, abstracts, documents and reports.

It is one Next.js app with a PostgreSQL database. What works, what was tested and what still needs an outside account is listed in [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).

## Setup on a new Windows laptop

1. Right-click the ZIP, choose **Extract All**, and open the new folder.
2. Double-click `setup.bat`. If a blue "Windows protected your PC" box opens, choose **More info**, then **Run anyway**.
3. It installs Node.js for this project if needed, the packages, the database and the two partner accounts, builds the app and opens it. It also installs the Microsoft Visual C++ runtime if that is missing. Windows then asks for permission once. The first time needs internet and takes 5 to 15 minutes.
4. Later, double-click `start.bat`.

It makes a new `.env.local` with its own passwords. Do not pass on yours.

## Start it on this computer

You need Node.js 22.18 or later. PostgreSQL does not have to be installed: a private copy comes with the packages and keeps its data in `~/.zenith-business-manager`, outside OneDrive.

```bash
npm install
npm run setup     # creates .env.local, the database and the two partner accounts
npm run build
npm start         # http://localhost:3100
```

The first sign-in emails and passwords are in `.env.local` (`PARTNER1_*` and `PARTNER2_*`). Each partner chooses a new password the first time.

After restarting the computer, start the database first:

```bash
npm run db:local start
npm start
```

Use `npm start` for daily work. `npm run dev` is for changing the code: it prepares each page when you first open it, so moving between pages is slow. Stop the running app before `npm run build`.

## Commands

| Command | What it does |
| --- | --- |
| `npm start` | Runs the built app on port 3100 |
| `npm run dev` | Runs it for development on port 3100 |
| `npm run build` | Makes the production build |
| `npm run setup` | First-time local setup. Safe to repeat |
| `npm run db:local start` / `stop` / `status` | The private local PostgreSQL |
| `npm run db:migrate` | Applies database migrations |
| `npm run db:seed` | Creates missing partner accounts and the default abstract template |
| `npm run backup` | Copies all records and files to a private folder. Add `-- --online` for the live app |
| `npm run user:password -- <email>` | Sets a temporary password when email is not connected |
| `npm run typecheck`, `npm run lint` | Code checks |
| `npm test` | Unit and integration tests |
| `npm run test:e2e` | Builds the app, then tests it in Chrome |

Tests use their own databases (`zenith_manager_test`, `zenith_manager_e2e`) and refuse any other name, so they cannot touch business records. Browser tests use the Chrome that is already installed; set `E2E_BROWSER=msedge` for Edge.

## The board

**Board** shows every enquiry and project under its college. Drag a card to its next step, or hold it first on a phone. The small arrow on each card does the same.

| Step | What is in it | What dropping a card there does |
| --- | --- | --- |
| Enquiry | Open enquiries | Nothing can be moved back here |
| Confirmed | Projects with no money received yet | Converts the enquiry to a project |
| Advance paid | Projects with money received, before the work starts | Asks for the amount and records the payment |
| Project work | Everything from planning to revision | Sets the status to Development |
| Handed over | Delivered and completed projects | Sets the status to Delivered |

Lost, rejected, cancelled and archived records are not shown.

## The client form

`/start` is a public page that clients fill in without an account: their details, an abstract as a file or as text, or "I don't have an idea yet" with what they like. College is chosen from the colleges the partners have used, added or edited, and a client can type one that is missing. Partners share its link from **Enquiries > Client form**. Each entry arrives as a new enquiry, with the file attached and a notification for both partners.

A PDF, Word (.docx) or text abstract is read as soon as the form is sent. The title, description, category, department, course, year and student names are added to the enquiry where the client left them out, and both convert forms start with them. What the client typed is never replaced. When a partner adds an enquiry, **New enquiry** reads an uploaded abstract the same way.

The page shows nothing that is stored in the app except the business name. Files are limited to 10 MB and to PDF, Word, PowerPoint, text and photos, and their content is checked. One connection can send 40 forms an hour, and all clients together 200 a day (`src/server/crm/client-form.ts`).

## How the money works

- Amounts are stored as whole paise. No calculation uses decimal fractions.
- **Agreed value** is what a client promised. **Collected** is what arrived. **Profit** is collected money less project expenses and approved referral commission. The three are never mixed.
- Payments, expenses, withdrawals and commission payments cannot be edited or deleted, by the app or by a direct database command. A mistake is cancelled by a reversal with a reason, and both entries stay visible.
- A referral person's rate is copied onto each project. Changing their rate later affects only new projects.
- Commission lowers the profit only once it is approved.
- Profit is split 50/50 unless a project says otherwise. Hardware costs follow the rule chosen for that project.
- A withdrawal is not an expense. It lowers only that partner's balance.
- Settling fixes both shares of the profit so far. Later changes to the split do not alter it.

Example: ₹30,000 collected, ₹3,000 commission and ₹2,000 expenses leave ₹25,000, or ₹12,500 each.

## How the code is arranged

| Folder | Contents |
| --- | --- |
| `src/app` | Pages and API routes |
| `src/components` | Interface parts |
| `src/actions` | Server actions. Each one checks the session, the permission and the input. Only signing in and the client form work without a session |
| `src/server` | Business logic by area: `crm`, `projects`, `finance`, `whatsapp`, `abstracts`, `documents`, `reports`, `integrations`, `notifications`, `auth` |
| `src/server/finance/engine.ts` | Every money calculation. Pages and reports all use it |
| `src/lib` | Shared helpers, labels and validation rules |
| `prisma` | Database schema, migrations and seed |
| `tests` | `unit`, `integration` and `e2e` |

## Guides

- [Put it online](docs/DEPLOYMENT.md)
- [Connect WhatsApp, AI, Google Sheets, email and storage](docs/INTEGRATIONS.md)
