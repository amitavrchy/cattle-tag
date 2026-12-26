# Cattle Tag Records

Official ear tag records for vet clinics: scan at the chute with no signal, sync later, and answer a federal records request within 48 hours.

_A portfolio project. It is complete enough to run and test, but it is not a live service, and the people in it are made up._

![Start page with a live tag number check](docs/images/landing.png)

![The phone app](docs/images/phone.png)

<details><summary>More screens</summary>

![The clinic overview with an open 48-hour request](docs/images/today.png)

![Tag records](docs/images/records.png)

</details>

The federal rules behind it, and the free tools that already cover part of the job, are in [docs/market-and-rules.md](docs/market-and-rules.md).

## What it does

- Phone app with its own database: tag all day without signal, close the app, sync later
- Bluetooth readers that act as a keyboard, camera for printed barcodes, typing, and pasted lists
- Checks each number: official US, foreign, manufacturer code, test code or misread
- Finds the same tag twice, on the phone and on the server, even when two phones sync at once
- Shows both versions when the phone and the clinic changed the same record
- Records request clock: 48 hours from receipt, with matching records and numbers not found
- Export as VET-CVI spreadsheet, CSV or PDF; import CSV with an error report
- Movements between premises, history of every change, void instead of delete, team roles
- Monthly plan per veterinarian through Stripe or a test mode. Tagging and exports never stop

## What was hard

- **A database on the phone.** A vet can tag all day without signal, close the app, and sync at night. Sending the same batch again adds nothing twice.
- **Two people, one animal.** When the phone and the clinic both changed a record, both versions are shown and a person decides. Nothing is overwritten quietly.
- **Readers that act as keyboards.** Tag readers type into whatever box has focus. The scan screen takes focus back by itself, so a scan does not get lost. That bug only showed up in tests on the iPhone simulator.
- **Records that hold up.** Every change keeps its history, and a mistake is voided with a reason instead of deleted.

## Try it

You need Docker. Copy `.env.example` to `.env`, fill in the first three values, then

```bash
docker compose up --build            # http://localhost:8083
docker compose run --rm seed         # demo accounts, for the one-click buttons
```

Open http://localhost:8083 and pick a demo account on the start page. Texts, emails and payments are simulated.

Or everything in one container, with data that starts fresh each time:

```bash
docker build -f demo/Dockerfile -t demo . && docker run --rm -p 8080:8080 demo
```

The same container can run as a public demo:

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/amitavrchy/cattle-tag)

## How it fits together

```mermaid
flowchart LR
  T[Tag reader] --> P[Phone app<br>own database]
  P -- sync when in range --> A[API<br>NestJS]
  W[Clinic website<br>React] --> A
  A --> R[Tag number rules<br>and exports]
  A --> D[(PostgreSQL)]
  A --> S[(Encrypted files<br>disk or S3)]
```

| Folder | What | Built with |
|---|---|---|
| [backend](backend) | API on port 3003 | NestJS, Prisma, PostgreSQL |
| [frontend](frontend) | Website | React, Vite |
| [mobile](mobile) | Android and iPhone app | Flutter, Riverpod |
| [docs](docs) | Rules, with sources | |
| [demo](demo) | Everything in one container | nginx, PostgreSQL |

In the backend, `src/rules` holds the law and has no database code. `src/modules` holds this product's features. `src/platform` holds sign-in, encryption, files, messages, audit log and errors, and is shared with two sister projects, [Nebraska Property Tax Credit](https://github.com/amitavrchy/nebraska-property-tax-credit) and [80 Hours](https://github.com/amitavrchy/medicaid-hours), so a fix there belongs in all three. In the website and phone app the shared part is the `kit` folder.

## Work on it

```bash
cd backend && npm ci && cp .env.example .env    # then fill in JWT_SECRET and DATA_KEY
npm run db:migrate && npm run db:seed && npm run start:dev
cd frontend && npm ci && npm run dev
cd mobile && flutter pub get && flutter run --dart-define=API_URL=http://10.0.2.2:3003
```

The backend needs PostgreSQL 16 or newer. `10.0.2.2` is this computer as seen from the Android emulator. A release build of the phone app needs an `https` address in `API_URL`.

### Tests

```bash
cd backend && npm test       # rules and API; needs an empty database, see test/env.js
cd frontend && npm test
cd mobile && flutter analyze && flutter test
cd mobile && flutter test integration_test    # on an emulator, with the API and demo data running
```

GitHub runs the first three, builds the Docker images and the Android app, and checks the demo container on every push ([ci.yml](.github/workflows/ci.yml)).

## Settings

The API checks its settings when it starts and stops with a clear message if one is wrong. [backend/.env.example](backend/.env.example) lists them all.

| Name | Meaning |
|---|---|
| `DATABASE_URL` | PostgreSQL address |
| `JWT_SECRET` | Signs sign-in tokens |
| `DATA_KEY` | Encrypts personal data and files. **If it is lost, they cannot be read again** |
| `CORS_ORIGINS` | Website addresses that may call the API. Not needed when both share one address |
| `PUBLIC_API_URL`, `PUBLIC_WEB_URL` | Used in links and emails |
| `FILE_DIR` | Where encrypted files are kept |
| `S3_BUCKET`, `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Optional. Keeps files in S3-compatible storage instead |
| `DEMO` | `true` opens the made-up accounts to every visitor. It refuses to start beside Stripe, Twilio or Resend keys |
| `JOBS_ENABLED` | Reminders and daily jobs |
| `TRUST_PROXY` | `true` only behind one reverse proxy |
| `TWILIO_*` | Text messages. Without them, texts are only recorded |
| `RESEND_API_KEY`, `EMAIL_FROM` | Email. Without them, emails are only recorded |
| `PLAN_CENTS` | Monthly price per veterinarian. The default is a placeholder |
| `PAYMENTS` | `off`, `simulated` or `stripe`. Production refuses `simulated`, except with `DEMO=true` |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Needed when `PAYMENTS=stripe` |

## API

All paths start with `/v1`. In development the full description is at http://localhost:3003/docs. There is also `/auth/*` and `/team`, plus `/health` and `/ready` without `/v1`.

| Area | Paths |
|---|---|
| Demo | `GET /demo`, `POST /demo` |
| Tag records | `/tags`, `/tags/:id`, `/tags/:id/void`, `/tags/export`, `/tags/import` |
| Phone sync | `/sync/push`, `/sync/pull` |
| Number check | `/eid/:value` |
| Records requests | `/requests`, `/requests/:id/file`, `/requests/:id/answer` |
| Clinic | `/dashboard`, `/premises`, `/movements`, `/vets`, `/audit` |
| Billing | `/billing`, `/billing/checkout`, `/billing/portal`, `/billing/webhook` |

Roles: `CLINIC_ADMIN`, `VET`, `STAFF`, `SYSTEM_ADMIN`. Errors look like `{ "error": { "code", "message", "details", "requestId" } }`.

## Putting it online

1. Run the Docker images behind something that handles HTTPS, with `NODE_ENV=production`. The API then sends sign-in cookies over HTTPS only.
2. Behind a second proxy (a load balancer, for example), rate limits see the proxy's address. Set nginx's `real_ip` options for it in [frontend/nginx.conf](frontend/nginx.conf).
3. In Stripe, point a webhook at `/v1/billing/webhook` with `checkout.session.completed`, `invoice.paid`, `invoice.payment_failed`, `customer.subscription.updated` and `customer.subscription.deleted`.
4. `scripts/backup.sh` saves the database and files, and `scripts/restore.sh` puts them back. Keep `DATA_KEY` somewhere else: without it a backup cannot be read.
5. For a public demo, use the container in [demo](demo). It takes no keys, holds only made-up people, and starts with fresh data each time.
6. To go back to an older version, start the older image. Migrations so far only add columns and tables, so older code keeps working.

## Known limits

- The VET-CVI file follows the published import guide but was never loaded into a real account.
- No physical Bluetooth reader was tested, and readers that need their own protocol are not supported.
- The app does not issue inspection certificates (CVIs).
- Records on the phone rely on the phone's own encryption.
- No portal for ranchers.
- Stripe, Twilio and Resend were tested against stand-ins, not real accounts.
- Uploaded files are not scanned for viruses.
- No error tracking service. The About page explains what happens to data, but there is no legal privacy policy or terms.
- The phone app is signed with a test key and is not in any app store.
