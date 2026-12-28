# Implementation status

Last checked on 28 December 2026.

All 15 sections are built and work with a real PostgreSQL database. The app runs on this computer. It has not been put online, and no outside service has been connected.

## What is built

| Section | What it does |
| --- | --- |
| Dashboard | What needs attention today, next deadlines, money for the chosen period, enquiry conversion, recent activity |
| Enquiries | List and board, follow-ups, duplicate check, conversion to a project, WhatsApp inbox with review |
| Projects | Status, tasks, instalment plan, payments, expenses, commission, documents, team, activity |
| Clients, Colleges, Referrals | Records with their history and totals |
| Finance | Payments, amounts due, commissions, full ledger |
| Expenses | Project and general expenses, with receipts and money spent by a partner |
| Partner Accounts | Shares, settlements, withdrawals and balances |
| Abstract Manager | Upload, text extraction, review, idea library, generation, PDF and Word export |
| Tasks & Deadlines | Today, list and calendar views, with urgent and overdue marks |
| Documents | Private uploads with type, content and size checks |
| Reports | On screen and as CSV, Excel and PDF |
| Integrations | Setup, connection tests and honest status for each service |
| Settings | Business details, profit rules, accounts, notifications, audit log |

Also built: sign-in with two roles (owner and partner), password reset, search across records, notifications, a daily job, phone layouts, and Windows setup and start files.

## What was tested

| Check | Result |
| --- | --- |
| Type check, lint and production build | Pass, 28 December 2026 |
| Unit and integration tests (`npm test`) | 118 of 118 pass, 28 December 2026 |
| Browser tests in Chrome, desktop and phone size | 17 of 17 pass, 23 December 2026 |
| Browser tests for abstracts, exports and the money flow | Pass again on 28 December 2026, after the last PDF change |
| Private settings in the browser files | None found |

The required workflows and where each is tested:

| Workflow | Tests |
| --- | --- |
| A. Enquiry to project with every detail kept | `crm`, `business.spec` |
| B. ₹30,000 project paid in three parts | `finance` |
| C. Commission rate changed later, old projects unchanged | `finance` |
| D. ₹25,000 profit, ₹12,500 each, withdrawal and settlement | `finance`, `business.spec` |
| E. Urgent and overdue deadlines, sorting and filters | `overview` |
| F. Old abstract to a clean Zenith abstract in PDF and Word | `abstracts`, `abstracts.spec` |
| G. WhatsApp webhook, repeats, review, approve, reject, missing credentials | `whatsapp`, `whatsapp.spec` |
| H. Blocked access, server-side permissions, protected money records, hidden secrets | `security`, `access.spec` |

WhatsApp, AI, Google Sheets and email were tested with made-up requests and replies. None has been tried with a real account.

## Awaiting external configuration

[docs/INTEGRATIONS.md](docs/INTEGRATIONS.md) has the steps.

| Service | Needs | Until then |
| --- | --- | --- |
| WhatsApp Business | Meta Business app, access token, phone number ID, app secret, public https address | Add chats by hand in the inbox |
| WhatsApp on the phone and here together | Tech Provider or Solution Partner access from Meta | Use a separate test number |
| AI provider | Anthropic or Gemini API key | Keyword rules suggest details. Improved wording is unavailable |
| Google Sheets | Service account and a shared spreadsheet | Use the CSV and Excel exports |
| Email | Resend key and a verified domain | Notifications stay in the app. Reset passwords with `npm run user:password` |
| Hosting | Vercel, a PostgreSQL database and a private Supabase bucket | Runs on this computer only |

## Assumptions

- General business expenses do not reduce the partners' balances unless that is switched on in Settings.
- Projects are archived, never deleted. Money records are corrected by reversal.
- Commission reduces profit only after approval.
- The app uses its own secure sign-in instead of Supabase Auth, so it also works without a cloud account.

## Known limitations

- PDF exports cannot show Malayalam or emoji. Those characters print as "?". Word exports keep them.
- Scanned PDFs without readable text are reported, not read. There is no OCR.
- Old `.doc` files must be saved as `.docx` first.
- Google Sheets export goes one way.
- Changing the storage type does not move files that are already uploaded.
- The database driver prints a deprecation warning during some requests. It has no effect today.

## Deployment readiness

Ready to use on this computer. The code, migrations, daily job and health check are prepared for Vercel and Supabase, but that has not been tried. Follow [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), and change the first passwords before entering real records.
