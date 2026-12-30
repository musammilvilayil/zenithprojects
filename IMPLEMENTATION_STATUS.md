# Implementation status

Last checked on 30 December 2026.

All 15 sections are built and work with a real PostgreSQL database. The app runs online on Vercel with a Supabase database and private file storage, and on this computer with its own separate database. WhatsApp, AI, Google Sheets and email have not been connected.

## What is built

| Section | What it does |
| --- | --- |
| Dashboard | What needs attention today, next deadlines, four money figures for the chosen period, the monthly chart. Everything else is under **More figures and recent activity** |
| Enquiries | List and board, follow-ups, duplicate check, conversion to a project, WhatsApp inbox with review. A new enquiry and the convert form can be filled in from the student's abstract |
| Board | Every enquiry and project under its college, in five steps from enquiry to handover. Dragging a card converts it, records the advance or sets its status |
| Client form (`/start`) | A public page where clients enter their details and send an abstract, or ask for an idea. It becomes an enquiry, and what the abstract says is filled in |
| Projects | Status, tasks, instalment plan, payments, expenses, commission, documents, team, activity |
| People: Clients, Colleges, Referrals | Records with their history and totals |
| Finance | Payments, amounts due, commissions, full ledger |
| Finance > Expenses | Project and general expenses, with receipts and money spent by a partner |
| Finance > Partner accounts | Shares, settlements, withdrawals and balances |
| Abstracts | Upload, text extraction, review, idea library, generation, PDF and Word export |
| Tasks | Today, list and calendar views, with urgent and overdue marks |
| Documents | Private uploads with type, content and size checks |
| Reports | On screen and as CSV, Excel and PDF |
| Settings > Integrations | Guided set-up, connection tests and honest status for each service |
| Settings | Business details, profit rules, accounts, notifications, audit log |

Also built: sign-in with two roles (owner and partner), password reset, search across records, notifications, a daily job, phone layouts, and Windows setup and start files.

## What was tested

| Check | Result |
| --- | --- |
| Type check, lint and production build | Pass, 30 December 2026 |
| Unit and integration tests (`npm test`) | 149 of 149 pass, 30 December 2026 |
| Browser tests in Chrome, desktop and phone size | 27 of 27 pass, 30 December 2026 |
| Private settings in the browser files | None found |
| Online app, 29 December 2026 | Sign-in, 17 pages, the monthly report as PDF, Excel and CSV, and the storage connection test work. Nothing was entered, so saving records and uploading documents online were not tried |

The required workflows and where each is tested:

| Workflow | Tests |
| --- | --- |
| A. Enquiry to project with every detail kept, and details read from an abstract | `crm`, `pipeline`, `abstracts`, `business.spec`, `board.spec` |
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

## Assumptions

- General business expenses do not reduce the partners' balances unless that is switched on in Settings.
- Projects are archived, never deleted. Money records are corrected by reversal.
- An enquiry can be deleted until it becomes a project. Its notes and follow-ups go with it, its files stay in Documents, and a linked WhatsApp chat goes back to the inbox.
- Commission reduces profit only after approval.
- Anyone with the link can fill in the client form. They also see the names of the listed colleges. A college that is not in the list yet is added with the name the client typed, and other clients see it only after a partner has used or edited it. Archiving a college takes it off the form.
- The app uses its own secure sign-in instead of Supabase Auth, so it also works without a cloud account.

## Known limitations

- PDF exports cannot show Malayalam or emoji. Those characters print as "?". Word exports keep them.
- Scanned PDFs without readable text are reported, not read. There is no OCR.
- Student, college and course details are picked from an abstract by built-in rules. An unusual layout can leave some out, so the form asks for a check before saving.
- Old `.doc` files must be saved as `.docx` first. A client can send a `.doc`, slides or a photo with the form, but project details cannot be read from those.
- Google Sheets export goes one way.
- Changing the storage type does not move files that are already uploaded.
- The database driver prints a deprecation warning during some requests. It has no effect today.

## Deployment readiness

Online since 29 December 2026. [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) has the steps that were used. Before entering real records:

- Both partners change their first password.
- Run `npm run backup -- --online` regularly. The free Supabase plan has no automatic backup and pauses a project that is not used.
- Keep Supabase's Data API off. The app does not use it, and the tables have no row-level rules.
- Check that the daily job has run: it is set for 7:00 am India time and has not been seen running online yet.
