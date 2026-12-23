-- Accounts with a temporary password must set their own before using the app (ADR-054). Additive:
-- a constant default is a metadata-only change, so existing rows are not rewritten.
ALTER TABLE "users" ADD COLUMN "must_change_password" BOOLEAN NOT NULL DEFAULT false;
