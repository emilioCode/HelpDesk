# End-to-end tests (Playwright)

They open the application in a real browser and do what a person does with an order in **Buzón** (`/inbox`) and **Completadas**
(`/finished`), switch the assistant of a company off and on while its people are using it, and open an order from the start page. They run **only on your computer**: they are not part of the CI and no check depends on them.

They use their own stack, the Compose project `helpdesk-e2e`, with its own database, mail catcher and secrets. Your usual stack
(project `helpdesk`) and your `.env` are not read or changed, and both can run at the same time.

## Requirements

- Docker with Compose v2
- Node 22 or later
- Memory for a second SQL Server: about 1.5 GB free inside Docker. With your usual stack up too, give Docker Desktop 6 GB or more
  (Settings, Resources). When Docker runs out of memory it ends containers; the database of the tests is set to be the first, and
  `npm run stack:up` starts it again.

## Run them

```sh
cd e2e
npm ci
npm run browser        # once: downloads the Chromium of Playwright
npm run stack:up       # builds the application, creates the database and loads the fictional data
npm test
npm run stack:down     # deletes the stack AND its database
```

The first `stack:up` takes several minutes (on Apple Silicon, SQL Server runs under emulation). Between runs you can leave the stack up
and repeat `npm test`: each test creates its own order. After changing the application, run `npm run stack:up` again to rebuild it.

| Command | What it does |
|---|---|
| `npm run stack:status`, `npm run stack:logs` | State and last logs of the stack |
| `npm test -- inbox` | Only one file; `npm test -- -g "reopened"` runs the tests with that text in the title |
| `npm run test:headed` | With the browser visible |
| `npm run test:ui` | The Playwright window: pick tests and see each step |
| `npm run test:debug` | Step by step with the inspector |
| `npm run report` | Opens the report of the last run, with a screenshot and a trace of each failure |

To look around by hand, open http://localhost:8093 with `e2e.root`, `e2e.admin` or `e2e.tecnico` and the password in `.env.e2e`. The messages the
application sends are in http://localhost:8094.

## Environment variables

All are optional and are read by `stack:up` when it creates `.env.e2e`. To change them later, run `stack:down` first.

| Variable | Default |
|---|---|
| `E2E_PORT` | `8093`, the application |
| `E2E_MAIL_PORT` | `8094`, the mail catcher |
| `E2E_ROOT_PASSWORD`, `E2E_ADMIN_PASSWORD`, `E2E_TECH_PASSWORD` | Random. Only letters, digits and `. _ - / :` |

The password of SQL Server and the keys of the application are always random. `.env.e2e` is ignored by git and deleted by `stack:down`.
If it is lost while the database still exists, delete the stack with `docker compose -p helpdesk-e2e down -v`.

## What is here

| Path | Purpose |
|---|---|
| `tests/` | The scenarios |
| `support/` | Sign-in, the orders screen, and the API calls that prepare the order of each test |
| `db/seed.sql` | One fictional company, a root, an administrator, a technician and a customer |
| `scripts/stack.mjs`, `docker-compose.e2e.yml` | The stack |

## Writing tests

- Prepare the order through the API (`support/api.ts`); do on the screen only what the test is about.
- Check that a change was saved by loading the page again, not by the click.
- Wait for what the person sees or for the answer of the server, never for a number of seconds.
- Use only fictional data: the repository is public.
- A test that finds a bug of the application is marked `test.fixme` with the reason. Do not loosen it.

The mail is never sent out: the company of the tests uses the catcher of `docker-compose.mail.yml`.
