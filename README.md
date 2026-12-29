# Stationery POS Cloud

A cloud point of sale for stationery shops: fast counter billing, stock, customer and vendor khata
(credit ledgers), refunds, reports and an AI assistant. One deployment serves several shops, each with
its own separate database.

## Features

- **Billing terminal:** barcode scan or search, item and bill discounts, optional customer name,
  80 mm receipts and reprints
- **Refunds:** partial or full, with stock put back automatically
- **Catalogue:** products, categories, box and piece units, restocking, stock history
- **Low-stock alerts:** live badge and list, with export per category
- **Khata:** customer Udhaar and vendor dues, with monthly and lifetime statements (CSV and PDF)
- **Dashboard:** sales, orders and payment methods, updated live
- **Import and export:** products from CSV or Excel; exports as CSV, Excel and PDF
- **AI assistant:** answers in English, Urdu and Roman Urdu (Groq)
- **Staff:** Admin and Cashier roles, temporary passwords, audit log
- **Multi-shop:** the username decides the shop at sign-in; no shop selector

## Tech stack

| Area | Technology |
|---|---|
| Monorepo | pnpm workspaces, Turborepo, TypeScript (strict) |
| Web | Next.js 16, React 19, Apollo Client 4, Tailwind CSS 4, shadcn/ui |
| API | NestJS 12, Apollo Server 5 (code-first GraphQL), `graphql-ws` subscriptions |
| Data | PostgreSQL (Neon), Prisma 7, Redis, BullMQ |
| Tests | Vitest, Playwright |
| Hosting | Vercel (web), Render (API), Neon (one project per shop) |

## Project structure

```
apps/api                 NestJS GraphQL API
apps/web                 Next.js web app
packages/contracts       GraphQL schema, error codes, event types
packages/database        Prisma schema, migrations, development seed
packages/domain          Money, bill, refund and date calculations
packages/validation      Shared Zod validation
packages/testkit         Test helpers
e2e                      Playwright end-to-end tests
infra                    Local PostgreSQL and Redis (Docker Compose)
scripts                  Quality checks and development scripts
tools                    Performance tests and the old system's data migration
docs                     Runbooks and progress notes
```

## Getting started

### Requirements

- Node.js 24 and pnpm 11
- PostgreSQL and Redis, through Docker or WSL

### Setup

1. Install the packages:

   ```bash
   pnpm install
   ```

2. Copy each example file, then fill in the values:

   | Copy | To |
   |---|---|
   | `.env.example` | `.env` |
   | `apps/api/.env.example` | `apps/api/.env` |
   | `apps/web/.env.example` | `apps/web/.env.local` |
   | `packages/database/.env.example` | `packages/database/.env` |

   Use the same local passwords in all of them. Create `SETTINGS_ENCRYPTION_KEY` with:

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```

   > Use local databases for development. Never put a live shop's database URL in these files.

3. Start the services and prepare the database:

   ```bash
   pnpm services:up
   pnpm db:migrate
   pnpm db:seed
   ```

4. Create the first admin (it asks for a temporary password):

   ```bash
   pnpm build
   pnpm --filter @pos/api cli:create-admin shop1 <username> --full-name "<Full Name>"
   ```

5. Start the app:

   ```bash
   pnpm dev
   ```

   The web app runs at http://localhost:3001 and the API at http://localhost:4001.

## Environment variables

The main API variables; the full list is in `apps/api/.env.example`.

| Variable | Purpose |
|---|---|
| `SHOP1_DATABASE_URL` | Shop 1's pooled database URL (falls back to `DATABASE_URL`) |
| `SHOP2_DATABASE_URL` | Shop 2's pooled database URL; leave unset to run one shop |
| `REDIS_URL` | Redis connection |
| `WEB_ORIGIN` | Address of the web app |
| `SETTINGS_ENCRYPTION_KEY` | Encrypts stored settings such as the Groq key |
| `METRICS_TOKEN` | Protects the metrics endpoint |
| `SIGNUP_SECRET` | Enables self sign-up; off while two or more shops are configured |

The web app needs only `NEXT_PUBLIC_API_URL`.

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | Runs the API and web app |
| `pnpm build` | Builds everything |
| `pnpm verify` | Runs all quality checks, unit tests and the build |
| `pnpm test` | Unit tests |
| `pnpm test:integration` | Integration tests on local PostgreSQL and Redis |
| `pnpm test:e2e` | End-to-end tests (run `pnpm build` first) |
| `pnpm codegen` | Regenerates the Prisma client and GraphQL types |
| `pnpm check:secrets` | Scans for committed secrets (needs gitleaks) |

## Multiple shops

- Each shop has its own PostgreSQL database; bills, stock, khata and staff are never shared.
- Usernames are unique across all shops.
- The shop comes only from the signed-in session, never from the browser's request.
- To add a shop, follow [docs/runbooks/add-shop.md](docs/runbooks/add-shop.md).

## Deployment

A push to `main` runs CI. When it passes, GitHub Actions:

1. migrates every shop's database, stopping if one fails;
2. triggers the API deploy on Render;
3. copies the commit to the repository that Vercel builds the web app from.

GitHub Actions secrets: `SHOP1_DIRECT_DATABASE_URL`, `SHOP2_DIRECT_DATABASE_URL`,
`RENDER_DEPLOY_HOOK_URL` and `FORK_SYNC_TOKEN`. Use direct (non-pooled) URLs for the databases.

Keep Render's own Auto-Deploy off, so new code never goes live before its migrations.

## Documentation

| Topic | Document |
|---|---|
| Features and business rules | [FEATURES.md](FEATURES.md) |
| Architecture | [ARCHITECTURE.md](ARCHITECTURE.md) |
| System flows | [SYSTEM_DESIGN.md](SYSTEM_DESIGN.md) |
| Database | [DATABASE.md](DATABASE.md) |
| API | [API.md](API.md) |
| Technical decisions | [DECISIONS.md](DECISIONS.md) |
| Coding rules | [CODING_STANDARDS.md](CODING_STANDARDS.md) |
| Testing | [TESTING.md](TESTING.md) |
| Deployment and backups | [DEPLOYMENT.md](DEPLOYMENT.md) |
| Runbooks | [docs/runbooks](docs/runbooks) |

## License

Private project. All rights reserved.
