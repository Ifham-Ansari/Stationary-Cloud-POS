# Runbook: add a shop (ADR-054)

Each shop has its own Neon project; one deployment, one domain and one push serve them all. Never paste a
connection string into a chat, a ticket or a commit: it goes only into Render's environment, GitHub's secrets
or your own shell. Run nothing here against a database you are not setting up.

## 1. Before the multi-shop release reaches production (once)

1. **GitHub secret `SHOP1_DIRECT_DATABASE_URL`**: shop1's Neon **direct** URL (the value Render has as
   `DIRECT_DATABASE_URL`). Repository → Settings → Secrets and variables → Actions. Without it the `migrate`
   job fails ("No shop was migrated") and nothing deploys, which is safe but blocks the release.
2. **Render, API service → Settings:** set the health check path to `/health/live`. `/health/ready` queries
   shop1's database every few seconds and keeps its Neon compute from ever suspending. Optionally clear the
   pre-deploy command: migrations now run in GitHub Actions; a leftover `migrate:deploy` is harmless but only
   reaches shop1.
3. Merge. The `Deploy after CI` run migrates shop1 (adds `users.must_change_password`, default false), then
   deploys Render and Vercel. The web app may go live a few minutes before the API; during that window the
   sign-in check shows "Try again" until Render finishes.
4. **Smoke test shop1 with one shop configured:** sign in on a counter (already signed-in counters keep their
   session: old cookies count as shop1's), make a test bill on a test product, check the dashboard and khata.
   Everything must behave exactly as before.

## 2. Add shop2

1. **Neon:** create a new project for shop2 in the same region as shop1 and Render, with the same Postgres
   major version. Copy its **pooled** URL (host contains `-pooler`) and its **direct** URL; keep `sslmode=require`.
2. **Schema:** let `prisma migrate deploy` build it. Do not copy shop1's schema with `pg_dump --schema-only`:
   that skips the `_prisma_migrations` history (so every later migration would fail on shop2) and the default
   `shop_settings` row the first migration inserts.
   - Add the GitHub secret `SHOP2_DIRECT_DATABASE_URL` (shop2's direct URL).
   - Actions → the latest successful `Deploy after CI` run → **Re-run all jobs**. The `migrate` log must show
     `[shop2] prisma migrate deploy` and `Migrated: shop1, shop2.` It also redeploys the same commit (harmless).
3. **Defaults:** the migrations create the extensions (`citext`, `pg_trgm`), every table and constraint, and
   the `shop_settings` row with a placeholder shop name. Nothing else is seeded: no categories, products,
   customers or staff. Products come from the import screen (§4).
4. **Render, API service → Environment:** add `SHOP2_DATABASE_URL` = shop2's **pooled** URL and save (Render
   restarts the API). Nothing connects to shop2 until someone signs in to it. From now on public sign-up is
   off; accounts are created by each shop's admin.
5. **First admin:** Render → API service → **Shell** (it has the production variables):

   ```
   node dist/cli/create-admin.js shop2 <username> --full-name "<Full Name>"
   ```

   It asks for a temporary password (nothing lands in shell history). The username must not exist in any
   shop. The admin must choose their own password at first sign-in.

   Without a Render Shell (some plans have none): on your own machine, in `apps/api` after `pnpm build`, set
   the same variables in that shell only (`DATABASE_URL` or `SHOP1_DATABASE_URL`, `SHOP2_DATABASE_URL`,
   `REDIS_URL`, `SETTINGS_ENCRYPTION_KEY`, `METRICS_TOKEN`, `WEB_ORIGIN`, `NODE_ENV=production`) and run
   `pnpm cli:create-admin shop2 <username>`. Both shop URLs are needed: the username is checked in every shop.

## 3. Smoke test (both shops)

1. Sign in as shop2's admin at `https://pos.<domain>`: the "Set your own password" screen appears; set it.
2. In shop2: Settings (shop name, address, phone, receipt footer, GST rate; Groq key if wanted, each shop
   stores its own), then create one cashier on the Staff screen.
3. Sign in as that cashier on another browser: shop2's (empty) catalogue, no shop1 data anywhere.
4. Sign in to shop1 on a third browser: shop1's data as before; shop2's settings name does not appear.
5. Make one test bill in each shop and check that each dashboard counts only its own bill. Refund both.
6. Check Render's logs: signed-in requests carry `"shop":"shop1"` or `"shop":"shop2"`.

## 4. Afterwards

- Import shop2's products (Admin → Import), then set opening stock.
- Backups: `backup.yml` covers shop1 only. Add a second job for shop2 (its own read-only URL and R2 prefix)
  if shop2 needs the same weekly backup (DEPLOYMENT.md §7).
- If a migration ever fails for one shop, the run names it and deploys nothing: fix the cause, then re-run.
  Shops listed under "Migrated before it" are already on the new schema, which is additive, so the old API
  keeps working on them.
