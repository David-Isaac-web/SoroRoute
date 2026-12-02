-- `deleted_at` may already exist from the earlier add_deleted_at migration.
-- Keep fresh installs and databases with that migration applied compatible.
ALTER TABLE "username_registry" ADD COLUMN IF NOT EXISTS "deleted_at" TIMESTAMP(3);
