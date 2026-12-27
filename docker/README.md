# Running HelpDesk with Docker

Works the same on Windows, macOS and Linux. The only requirement is Docker with Compose v2.

```sh
cp .env.example .env      # set MSSQL_SA_PASSWORD, JWT_KEY and SECRETS_KEY (and HELPDESK_PORT if 8080 is taken)
docker compose up --build
```

Open http://localhost:8080 and sign in with account `root`, password `root`. This demo user comes from
`docker/db/02-seed.sql`; change the password after the first sign-in.

## What starts

| Service   | Purpose |
|-----------|---------|
| `db`      | SQL Server 2022, data kept in the `sqldata` volume |
| `db-init` | Creates `HelpDeskDB` and the demo seed once, then exits. Skips if the database already exists |
| `web`     | ASP.NET Core 6 API serving the Angular SPA on port 8080 |

## Common tasks

```sh
docker build --target tests .       # run the back end tests
docker build --target spa-tests .   # run the front end tests (Vitest)
# without Docker, in HelpDesk/ClientApp: npm test
# end-to-end tests in a browser, on a stack of their own: see e2e/README.md
docker compose down             # stop, keep data
docker compose down -v          # stop and delete the database
```

## Configuration

The app reads its connection string from `ConnectionStrings__HelpDesk`, set in `docker-compose.yml`.
For another environment (cloud, managed SQL), override that variable; no code change is needed.

### Security settings

| Variable | Purpose |
|----------|---------|
| `JWT_KEY` (`Jwt__Key`) | Signs the access tokens. Required, at least 32 characters, keep it secret. |
| `SECRETS_KEY` (`Secrets__Key`) | Encrypts the companies' mail password in the database. Required, at least 32 characters. Changing it makes the stored mail passwords unreadable. |
| `AUTH_ENFORCE` (`Auth__Enforce`) | `true` (default) rejects requests without a valid token. `false` is a transition mode that lets anonymous requests through; use it only for testing. |
| `JWT_EXPIRES_MINUTES` (`Jwt__ExpiresMinutes`) | Token lifetime, 60 minutes by default. The front end asks for a new token while the user is active. |
| `Jwt__ActiveCheckSeconds` | A valid token is also checked against the database so a disabled or deleted user stops working before it expires. The answer is remembered this many seconds per user, 30 by default (0 checks on every request). |
| `Auth__MaxFailedAttempts`, `Auth__LockoutMinutes` | Sign-in lockout, 5 attempts and 15 minutes by default. |
| `ForwardedHeaders__Enabled` (`FORWARDED_HEADERS_ENABLED`) | `false` by default. Set it to `true` only behind a reverse proxy that is the only way to reach the app: the app then trusts `X-Forwarded-For` and `X-Forwarded-Proto`, so the visitor limit of the tracking page counts real addresses. |
| `Tracking__PublicBaseUrl` (`TRACKING_PUBLIC_BASE_URL`) | The address customers open, used in the e-mail link and the QR. Empty uses the address of the request. |
| `Cors__AllowedOrigins` | Comma separated origins allowed to call the API from another site. Empty by default because the front end is served by the API itself. |

The app does not start without `Jwt__Key` and `Secrets__Key`. Never reuse the example values.

### Existing databases

The company mail password is stored encrypted and needs a wider column. Databases created before this change must run `db/migrations/001-widen-company-mail-password.sql` once. Plain-text user passwords are converted to hashes the first time each user signs in; a stored mail password is encrypted the next time its company is saved. The customer tracking page needs `db/migrations/002-order-tracking.sql` (a new table and a column of the activities); run it once too.

### Reading the e-mails the application sends

Tickets send e-mail (assigned, completed, approved) through the mail server saved in each company. To see those messages without sending anything out, start the stack with the mail catcher:

```sh
docker compose -f docker-compose.yml -f docker-compose.mail.yml up -d
```

Then point the company at it (Entidad screen, or in the database): mail server `mailpit`, port `1025`, any sender address and password. Open http://localhost:8025 to read what was sent (`MAILPIT_PORT` changes that port).

- This is for development only. The catcher uses a self-signed certificate generated on first start, so the web container runs with `Mail__AllowUntrustedCertificates=true`. Never set that in production.
- If an e-mail cannot be sent, the ticket change is still saved and the reason is written to the web container log (`docker compose logs web`), for example a wrong server, port or password.
- The application always asks the mail server for an encrypted connection (STARTTLS), so a real server must offer it, as Gmail and Microsoft 365 do on port 587.

## Running on a server

For a VPS with a domain, HTTPS, backups and updates, see [`docs/DEPLOYMENT.md`](../docs/DEPLOYMENT.md). It uses `docker-compose.prod.yml` (adds Caddy and keeps the app and the database off the host's ports) and `scripts/backup-db.sh`.

## Notes

- SQL Server images are amd64 only. On Apple Silicon, Docker Desktop runs them through emulation; enable
  "Use Rosetta for x86_64/amd64 emulation" for best results.
- `docker/db/01-schema.sql` is the root `script.sql` converted to UTF-8 without Windows file paths.
- Shell and SQL files under `docker/` are forced to LF line endings by `.gitattributes`.
