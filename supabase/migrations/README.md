# Attendance concurrency migration

This migration is additive. It keeps the existing DEVOTION tables and records.

For the current Supabase project:

1. Open the project SQL Editor.
2. Run `20261222_concurrent_attendance.sql` once.
3. Run `../tests/concurrent_attendance.sql`. It creates temporary test rows inside a transaction and rolls them back.
4. Deploy the matching application code only after both SQL scripts succeed.

The application expects the new version table and RPC to be present. Deploying the application before the migration will show a database setup error and will block new logins because distributed login rate limiting uses the same migration.

The app currently authenticates with one shared passphrase stored in `APP_ACCESS_PASSWORD`. It does not have Supabase Auth users, user IDs, or per-person sessions. The new logout clears that device's app cookie and local roster cache while preserving pending attendance marks. Individual account sign-out and per-user offline isolation require enabling and provisioning Supabase Auth users first.
