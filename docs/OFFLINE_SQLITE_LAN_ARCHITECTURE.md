# Offline Local Database and LAN Architecture

Status: SQLite compatibility adapter, guarded application integration, migration tests, and packaged Electron SQLite smoke test are implemented. The latest verified release is v1.1.67. JSON remains the default until the complete Single PC regression and recovery gates pass.

## Goals

- Preserve existing Electron and Express application behavior.
- Support offline Single PC and LAN Host/Client installations without Supabase, Vercel, or an internet connection.
- Keep all customer data on the customer's local machine/network.
- Never let LAN clients open the SQLite file directly.
- Preserve existing `data/db.json` during migration and provide a recoverable backup.

## Runtime topology

### Single PC

```
Electron UI
    |
127.0.0.1 Local Express API
    |
SQLite database in Electron userData/data
    |
Local backup directory / optional removable backup target
```

### LAN

```
Client Electron UI A ----+
Client Electron UI B ----+---- Host Express API ---- Host-local SQLite file
Client Electron UI C ----+             |
                                  Host backup service
```

Only the Host process opens the SQLite file. Client machines use authenticated API requests to the Host. The SQLite file must not be placed on a Windows network share or opened by multiple computers.

## Storage migration strategy

1. Keep the existing JSON store available as the source and rollback artifact.
2. Create the SQLite database beside the existing JSON file.
3. Validate the JSON source before importing it.
4. Copy an immutable pre-migration JSON backup.
5. Import the current state in one SQLite transaction with a SHA-256 checksum.
6. Verify the imported state after close/reopen.
7. Do not remove or rewrite the original JSON file during the migration stage.
8. Switch the application read/write path only after compatibility and regression tests pass.

The initial adapter stores the existing `DatabaseState` as a checksummed JSON payload in SQLite. This is a compatibility bridge, not the final normalized relational schema. It avoids an unsafe all-at-once rewrite of the application's business logic. Later stages can move high-value entities to relational tables with explicit migrations.

## SQLite configuration

- WAL journal mode.
- FULL synchronous durability.
- Foreign keys enabled for subsequent relational tables.
- 5-second busy timeout.
- Startup `PRAGMA quick_check` before state is exposed.
- Verify that each state update actually changed exactly one durable row; never report a missing-row write as successful.
- Host-local disk only.
- API-level transactions and validation.

WAL does not make a database file safe for direct multi-computer access over a network share. LAN access must remain API-based.

## LAN safety requirements

**Current blocker:** the local monolithic API still has wildcard CORS and no global server-side session/permission gate. UI login or hiding buttons is not API authorization. Existing waiter-access binding must not be treated as a secure LAN Host mode. Do not expose the local API to the LAN until a server-side authenticated route boundary, per-device pairing, and permission checks are implemented and tested.

- Explicit Host setup and Client pairing.
- Host listens on the LAN interface only when LAN mode is enabled; Single PC remains loopback-only.
- Authenticated, per-device LAN sessions and role-based authorization.
- Restrict allowed origins and hosts; do not use wildcard CORS for LAN mode.
- Windows Firewall rule limited to the configured local subnet/port.
- Server-side validation for every write.
- Stock, invoice numbering, payments and other critical writes execute atomically.
- Client disconnect must not create a second local database silently.
- Host shutdown/disconnect must produce a clear unavailable state.
- Backup and restore operations run on the Host and require exclusive/controlled access.

## Delivery stages

1. **SQLite compatibility adapter and migration tests** — added first; does not yet replace application storage.
2. **Application integration** — route `readDb`/`writeDb` through the adapter behind a feature-safe migration gate; retain JSON rollback.
3. **Single PC regression** — verify every business mode, JSON backup/restore through the existing API, startup, restart and installer runtime. SQLite integrity and missing-state-row failure checks are now covered by focused tests.
4. **LAN Host/Client** — controlled network binding, pairing, authentication, permissions and reconnect behavior.
5. **Concurrency and data integrity** — concurrent billing/stock/payment tests and recovery tests.
6. **Normalized SQLite schema** — incremental, reversible migrations after the compatibility layer is stable.

## Current opt-in integration

Set \`BOH_LOCAL_STORAGE_DRIVER=sqlite\` in the Electron process environment to use the SQLite adapter. The Windows CI Electron smoke test sets this flag explicitly and verifies that the app renders and its local API health endpoint responds. The flag is not enabled by default for existing customer installations yet.

## Release gate

Do not advertise SQLite or LAN mode as production-ready until the application uses the SQLite store by default, migration and rollback tests pass, Windows Electron runtime is verified, and two or more clients pass concurrent business workflow tests.
