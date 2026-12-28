# Settings and environment variables

The one list of what HelpDesk reads. With Docker Compose you write the variables in `.env` (start from `.env.example`);
`docker-compose.yml` passes them to the containers, some under another name. Without Docker the API takes the same settings from
`appsettings*.json` or from environment variables, where `__` stands for the `:` of the configuration (`Jwt__Key` is `Jwt:Key`).

## What the API checks when it starts

The API checks every setting of the two first tables before it serves anything. If one is missing or wrong it does not start, and one
message lists **all** the problems, each with the name of the variable and never with its value (`docker compose logs web`):

```
HelpDesk cannot start. Fix these settings (see docs/ENVIRONMENT.md):
 - JWT_KEY (Jwt__Key): too short, it needs at least 32 characters.
 - TZ: not a time zone this system knows. Use an IANA name such as America/Santo_Domingo, or UTC.
```

An optional setting that is missing or empty takes its default. Numbers are whole numbers, and flags are `true` or `false`.

Only what reaches the API can be checked by it. The variables that Docker Compose or another container reads (the last table) are
not: Compose itself stops when `MSSQL_SA_PASSWORD`, `JWT_KEY` or `SECRETS_KEY` is missing (and `DOMAIN` in production), and a wrong
value of the others shows as an error of Compose or of that container.

## Settings of the API, set from `.env`

| `.env` variable (API name) | Purpose | Default | Required | Valid format | Read by |
|---|---|---|---|---|---|
| `JWT_KEY` (`Jwt__Key`) | Signs the access tokens. Changing it signs everybody out. | none | yes | at least 32 characters; random, secret | API |
| `SECRETS_KEY` (`Secrets__Key`) | Encrypts the companies' mail password in the database. **If you lose or change it, the saved mail passwords cannot be read again.** | none | yes | at least 32 characters; random, secret | API |
| `MSSQL_SA_PASSWORD` (inside `ConnectionStrings__HelpDesk`) | Password of the database administrator. Compose builds the API's connection string with it. | none | yes | at least 8 characters mixing at least three of upper case, lower case, digits and symbols (SQL Server's rule). Use only `_` and `-` as symbols: `;` `=` `'` `$` break the connection string | `db`, `db-init`, API (in the connection string), `scripts/backup-db.sh` through `db` |
| `AUTH_ENFORCE` (`Auth__Enforce`) | `true` rejects requests without a valid token. `false` lets anonymous requests through; only for testing. | `true` | no | `true` or `false` | API, `scripts/ci-smoke.sh` |
| `JWT_EXPIRES_MINUTES` (`Jwt__ExpiresMinutes`) | Lifetime of a token. The front end renews it while the user is active. | `60` | no | 1 or more | API |
| `TZ` | Time zone of the business. The API dates new orders and checks their dates with it. With `UTC`, an order created in the evening of a zone behind UTC carries tomorrow's date. | `UTC` | no | IANA name (`America/Santo_Domingo`) or `UTC`. Not checked on Windows, which ignores it | API (.NET) |
| `TRACKING_PUBLIC_BASE_URL` (`Tracking__PublicBaseUrl`) | The address customers open, used in the e-mail link and the QR. In production it is `https://<DOMAIN>`. | empty: the address of the request | no | starts with `http://` or `https://`, or empty | API |
| `FORWARDED_HEADERS_ENABLED` (`ForwardedHeaders__Enabled`) | Trust `X-Forwarded-For` and `X-Forwarded-Proto`. Only behind a reverse proxy that is the only way to reach the app. The production file sets it to `true`. | `false` | no | `true` or `false` | API |

## Other settings of the API

`docker-compose.yml` does not pass these from `.env`. To set one, add it under `web` → `environment` in a compose override, or to the
environment of the process without Docker.

| Variable | Purpose | Default | Required | Valid format |
|---|---|---|---|---|
| `ConnectionStrings__HelpDesk` | The database, for a managed or external SQL Server. | set by Compose; `appsettings.json` has a development one | yes | a SQL Server connection string with a `Server` |
| `Jwt__Issuer`, `Jwt__Audience` | Names written in the token and checked in it. | `HelpDesk` | no | text (not checked) |
| `Jwt__ActiveCheckSeconds` | A valid token is also checked against the database, so a disabled user stops before it expires. The answer is remembered this long per user. | `30` | no | 0 or more (0 checks every request) |
| `Auth__MaxFailedAttempts` | Failed sign-ins before an account is locked. | `5` | no | 1 or more |
| `Auth__LockoutMinutes` | How long it stays locked. | `15` | no | 1 or more |
| `Tracking__DaysAfterApproval` | How long a tracking link works after the order is approved. | `30` | no | 1 or more |
| `Tracking__RequestsPerMinute` | Calls to the public tracking page per minute from one address. | `30` | no | 1 or more |
| `Cors__AllowedOrigins` | Other sites allowed to call the API. The front end does not need it. | empty | no | comma separated `http://` or `https://` origins without a final `/`, or `*` |
| `Mail__AllowUntrustedCertificates` | Accept any certificate of the mail server. **Development only**; `docker-compose.mail.yml` sets it. | `false` | no | `true` or `false` |

The usual settings of ASP.NET Core work too and are not checked here: `ASPNETCORE_ENVIRONMENT` (`Production` in the image,
`Development` uses the keys of `appsettings.Development.json`, which are public and only for that), `ASPNETCORE_HTTP_PORTS` (`8080` in
the image), `AllowedHosts` (`*`) and `Logging__LogLevel__*`.

## Variables the API never sees

| Variable | Purpose | Default | Required | Valid format | Read by |
|---|---|---|---|---|---|
| `HELPDESK_PORT` | Port of the host for the app. Not used in production. | `8080` | no | a port, optionally `address:port` | Docker Compose |
| `MAILPIT_PORT` | Port of the mail catcher, on this computer only. | `8025` | no | a port | Docker Compose (`docker-compose.mail.yml`) |
| `DOMAIN` | Public name of the server, without `https://`. | none | in production | a domain name | Docker Compose, Caddy (`docker/Caddyfile`), API (inside `Tracking__PublicBaseUrl`) |
| `COMPOSE_FILE` | On a server, `docker-compose.yml:docker-compose.prod.yml`, so every command uses the production setup. | `docker-compose.yml` | no | list of files | Docker Compose |

The containers also get fixed values written in the compose files (`ACCEPT_EULA`, and `MSSQL_MEMORY_LIMIT_MB` in the end-to-end
stack). The variables of the end-to-end tests are in [`e2e/README.md`](../e2e/README.md).
