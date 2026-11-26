# Backend storage adapters

The backend uses memory storage for local development and Google Sheets/Drive
for production. API state collections are loaded from Sheets at startup and
changes are written before successful mutation responses are returned. The
Sheets adapter appends versioned `UPSERT`/`DELETE` events. Image and document
data URLs are extracted to Drive; Sheets stores their Drive references.

Set `STORAGE_PROVIDER=google` in production. The API intentionally refuses to
start in production with memory storage, because serverless memory is temporary.
Configure `GOOGLE_SHEETS_SPREADSHEET_ID`, `GOOGLE_SHEETS_TAB`,
`GOOGLE_SERVICE_ACCOUNT_EMAIL`, and `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` for
Sheets. Enable both Sheets API and Drive API, and share the spreadsheet with the
service account as an editor.

For Drive, `GOOGLE_DRIVE_AUTH=oauth` supports a personal Google account.
Configure `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, and
`GOOGLE_OAUTH_REFRESH_TOKEN` only in the backend environment. The OAuth scope is
`drive.file`; the backend creates and uses its own `Evidenta MAI` folder, so no
existing folder ID is needed. The service-account option remains available with
`GOOGLE_DRIVE_AUTH=service_account` and `GOOGLE_DRIVE_FOLDER_ID`, but service
accounts cannot upload to a personal Google Drive because they have no personal
storage quota.

To obtain OAuth credentials, create a Web application OAuth client in Google
Cloud and add `https://developers.google.com/oauthplayground` as an authorized
redirect URI. Configure the OAuth consent screen and publish the app to
Production; refresh tokens for apps left in Testing can expire after seven
days. In OAuth Playground settings, enable the option to use your own OAuth
credentials and enter the client ID and secret. Request the scope
`https://www.googleapis.com/auth/drive.file`, authorize the Google account that
will own the files, exchange the code, then copy the returned refresh token to
`GOOGLE_OAUTH_REFRESH_TOKEN`. Never put OAuth credentials in frontend
configuration, commit them, or send them in chat. The refresh token is a secret
that grants the app continuing access to files it creates in Drive.

Use an institution-approved Google account and storage policy for real official
records; this OAuth option stores files in the personal account that authorized
the app.

`GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` accepts either a multiline PEM value or a
value with escaped `\n` sequences. Never put the key in frontend configuration
or commit it.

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

All protected API routes require a signed bearer token. Role and account status
are re-read from the active user record for every request; mock role headers
are ignored. Production no longer seeds development accounts. On the first
production start, configure `BOOTSTRAP_ADMIN_LOGIN` and a non-empty, unique
`BOOTSTRAP_ADMIN_PASSWORD`; the initial administrator
is then persisted with the rest of the application state.

For Vercel, create a backend project with the `backend` directory as its root.
The Express function is exposed through `api/index.ts`; the rewrite in
`vercel.json` forwards requests to it. Set `CORS_ORIGIN` to the deployed
frontend origin. Deploy the frontend as a separate project rooted at
`frontend` and set `VITE_API_BASE_URL` to the backend deployment URL. Set
`JWT_SECRET`, `VAULT_ENCRYPTION_KEY`, and the bootstrap administrator values
only in Vercel's backend environment settings; set `VITE_API_BASE_URL` only in
the frontend project.

Sheets and Drive do not provide database transactions or cross-instance
locking. The application persists state before acknowledging mutations, but
simultaneous writes from separate Vercel instances can conflict. This storage
choice is appropriate only while traffic and concurrent edits are low; use a
transactional database before relying on high-concurrency writes.

Note images and issue screenshots are limited to PNG, JPG, or WebP files up to
5 MB. General document uploads are validated on the server and limited to
100 MB. The large upload parser is only enabled after bearer-token validation;
other JSON requests are capped at 8 MB. In production, protected APIs reject
non-HTTPS requests. If TLS
terminates at a reverse proxy, set `TRUST_PROXY=true` only when that proxy
controls and sanitizes `X-Forwarded-Proto`.
