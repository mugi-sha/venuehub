# Database Integrity & Migration Report

## Current database
- MySQL/MariaDB InnoDB; schema file `database/schema.sql`.
- Isolated tests use `venuehub_test`; production `venuehub` was not modified by destructive tests.
- Schema constraints: PKs, FKs, unique email, availability unique venue/date, wishlist uniqueness, invitation token hash uniqueness, indexes on hot lookup columns.
- Parameterized SQL is used in inspected routes.

## Additive booking lifecycle migration
File: `database/migrations/20260409_booking_lifecycle.sql`
- Creates `booking_history` with FKs to `bookings` and `users`.
- Adds `cancellation_reason`, `cancelled_at`, `cancelled_by`, `completed_at` to `bookings`.
- Extends booking status ENUM to include `cancellation_requested` while preserving existing values.
- Non-destructive; does not delete or rewrite data.

Apply manually to a target MySQL 8 database after backup:
```sql
mysql -u <user> -p <db> < database/migrations/20260409_booking_lifecycle.sql
```
Note: if an identical `cancelled_by` FK already exists, skip the optional FK line.

## PostgreSQL / Neon assessment
Not performed as a live migration. Current code uses MySQL-specific SQL and cannot be switched by changing only the connection string:
- `DATE_FORMAT(...)`, `ON DUPLICATE KEY UPDATE`, `AUTO_INCREMENT`, `ENUM`, MySQL `JSON` semantics, `UTC_TIMESTAMP()`.
- Required: SQL translation, driver change (PyMySQL → psycopg), schema/data migration, transaction/connection-pool verification, and full CRUD/transaction regression suite.
- No destructive production migration was executed.

## Backup/recovery
- Not yet automated in repo.
- Recommendation: scheduled logical backups (`mysqldump --single-transaction --routines --triggers`), offsite retention, documented restore drill, and migration rollback SQL/snapshot before each release.
- A backup is not considered verified until a restore test has succeeded.

## Verification executed
- Full backend suite against freshly recreated `venuehub_test`: 66 passed; Phase 5.1 regression: 77 passed.
- Additive owner-onboarding migration `20261218_owner_onboarding.sql` rehearsed twice against isolated `venuehub_test` (objects and idempotence verified).
- No destructive tests ran against `venuehub`.
