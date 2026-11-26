# Backend storage adapters

The backend contains a memory provider for development and Google Sheets/Drive
adapters for server-side storage. The Sheets adapter appends versioned
`UPSERT`/`DELETE` events to the configured tab and reconstructs the latest
state when a collection is read. File bytes are handled by the Drive adapter;
large file contents must not be stored in Sheets.

To prepare Google access, create a service account, share the target spreadsheet
and Drive folder with its email, and set the service-account key only in the
backend environment. `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` accepts either a
multiline PEM value or a value with escaped `\n` sequences. Never put the key in
frontend configuration or commit it.

The adapter classes and their development provider are covered by
`src/googleRepositories.test.ts`.

The private modules use signed bearer tokens that expire after seven days; the
frontend clears the saved session and returns to login at expiry. Set
`JWT_SECRET` to a random secret of at least 32 bytes. The password vault remains locked unless
`VAULT_ENCRYPTION_KEY` is a stable 64-character hexadecimal value representing
32 random bytes. Generate each secret locally; keep both only in the ignored
backend `.env` or a deployment secret manager. Changing the vault key without
re-encrypting existing entries makes them unrecoverable. For local development,
generate values with
`node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
When no JWT secret is configured, local memory mode uses a process-only random
secret; tokens become invalid after a backend restart. Production and Google
mode require an explicit configured JWT secret.

**The Express routes have not yet been migrated to these providers.** The
running application still stores records, users, announcements, personal
notes, password entries, profile images, presence timestamps, issue reports,
and file metadata in process memory; this data is lost when the process
restarts. Setting `STORAGE_PROVIDER=google` alone does not make the API
persistent.

All protected API routes require a signed bearer token. Role and account status
are re-read from the active user record for every request; mock role headers
are ignored. Production no longer seeds the built-in development accounts.
Configure `BOOTSTRAP_ADMIN_LOGIN` and a unique
`BOOTSTRAP_ADMIN_PASSWORD` of at least 16 characters using a deployment secret
manager before starting the server. This bootstrap user is still held in
memory, so production deployment is not ready for persistent use until the API
routes are migrated to a durable provider.

Note images and issue screenshots are limited to PNG, JPG, or WebP files up to
5 MB. General document uploads are validated on the server and limited to
100 MB. The large upload parser is only enabled after bearer-token validation;
other JSON requests are capped at 8 MB. In production, protected APIs reject
non-HTTPS requests. If TLS
terminates at a reverse proxy, set `TRUST_PROXY=true` only when that proxy
controls and sanitizes `X-Forwarded-Proto`.
