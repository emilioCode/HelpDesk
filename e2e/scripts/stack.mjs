// Starts, shows and deletes the stack of the end-to-end tests. It is always the compose project "helpdesk-e2e", with its own database,
// ports and secrets: the stack of docs/ and docker/README.md (project "helpdesk") is never touched, nor its .env read.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { envFile, readSettings } from '../support/settings.mjs';

const PROJECT = 'helpdesk-e2e';
const root = fileURLToPath(new URL('../..', import.meta.url));
const files = ['docker-compose.yml', 'docker-compose.mail.yml', 'e2e/docker-compose.e2e.yml'];

const secret = (bytes = 24) => randomBytes(bytes).toString('hex');

function writeSettings() {
  const port = process.env.E2E_PORT || '8093';
  const mailPort = process.env.E2E_MAIL_PORT || '8094';
  const settings = {
    // Only this computer can reach it.
    HELPDESK_PORT: `127.0.0.1:${port}`,
    MAILPIT_PORT: mailPort,
    // The browser of the tests uses the same zone, so "today" is the same day on both sides.
    TZ: 'America/Santo_Domingo',
    MSSQL_SA_PASSWORD: `Aa1-${secret(12)}`,
    JWT_KEY: secret(32),
    SECRETS_KEY: secret(32),
    E2E_ROOT_PASSWORD: process.env.E2E_ROOT_PASSWORD || secret(12),
    E2E_ADMIN_PASSWORD: process.env.E2E_ADMIN_PASSWORD || secret(12),
    E2E_TECH_PASSWORD: process.env.E2E_TECH_PASSWORD || secret(12),
    E2E_MAIL_PASSWORD: secret(12),
    E2E_BASE_URL: `http://localhost:${port}`,
    E2E_MAIL_URL: `http://localhost:${mailPort}`
  };
  for (const [name, value] of Object.entries(settings)) {
    if (!/^[\w./:-]+$/.test(value)) throw new Error(`${name} may only have letters, digits and . _ - / :`);
  }
  const text = Object.entries(settings).map(([name, value]) => `${name}=${value}`).join('\n');
  writeFileSync(envFile, text + '\n', { mode: 0o600 });
}

function compose(...args) {
  // The variables of the shell win over --env-file, so the ones of the file are put over them and any COMPOSE_* is removed.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('COMPOSE_')));
  const all = ['compose', '-p', PROJECT, '--env-file', envFile, ...files.flatMap(f => ['-f', f]), ...args];
  const run = spawnSync('docker', all, { cwd: root, stdio: 'inherit', env: { ...env, ...readSettings() } });
  if (run.error) throw run.error;
  if (run.status !== 0) process.exit(run.status ?? 1);
}

function databaseExists() {
  const run = spawnSync('docker', ['volume', 'ls', '-q', '--filter', `label=com.docker.compose.project=${PROJECT}`,
    '--filter', 'label=com.docker.compose.volume=sqldata'], { encoding: 'utf8' });
  if (run.status !== 0) throw new Error(run.stderr || 'Docker does not answer.');
  return run.stdout.trim() !== '';
}

async function waitForTheApp() {
  const url = readSettings().E2E_BASE_URL;
  const limit = Date.now() + 120_000;
  while (Date.now() < limit) {
    const ok = await fetch(url).then(r => r.ok, () => false);
    if (ok) return url;
    await new Promise(done => setTimeout(done, 1000));
  }
  throw new Error(`${url} does not answer. See "npm run stack:logs".`);
}

const commands = {
  async up() {
    if (!existsSync(envFile)) {
      if (databaseExists()) {
        throw new Error(`There is a database of ${PROJECT} but its passwords (${envFile}) are gone. Delete it with:\n  docker compose -p ${PROJECT} down -v`);
      }
      writeSettings();
    }
    compose('up', '-d', '--build');
    compose('run', '--rm', 'e2e-seed');
    console.log(`Ready: ${await waitForTheApp()}   mail: ${readSettings().E2E_MAIL_URL}`);
  },
  status: () => compose('ps', '-a'),
  logs: () => compose('logs', '--tail', '200'),
  down() {
    if (!existsSync(envFile)) throw new Error(`Nothing to delete: ${envFile} does not exist.`);
    compose('down', '-v');
    rmSync(envFile);
  }
};

const command = commands[process.argv[2]];
if (!command) {
  console.error(`Usage: node scripts/stack.mjs ${Object.keys(commands).join('|')}`);
  process.exit(1);
}
try {
  await command();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
