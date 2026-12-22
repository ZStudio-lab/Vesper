#!/usr/bin/env node
// Run a build tool with TEMP/TMP pointed at a workspace-local, git-ignored folder.
//
// Why this exists: on some Windows machines child processes (esbuild, Electron
// helpers) are denied access to the system Temp folder and abort with
// "Access is denied" while cleaning up their temp directories. Routing the
// tools' temp files to <repo>/.tmp keeps `npm run build`, `dev` and
// `package:win` reliable without touching system settings.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = join(root, '.tmp');
mkdirSync(tmp, { recursive: true });

const [command, ...args] = process.argv.slice(2);
if (!command) {
  console.error('usage: node scripts/with-local-temp.mjs <command> [...args]');
  process.exit(2);
}

const result = spawnSync(command, args, {
  cwd: process.cwd(),
  stdio: 'inherit',
  env: { ...process.env, TEMP: tmp, TMP: tmp, TMPDIR: tmp },
  shell: process.platform === 'win32',
});

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
process.exit(result.status ?? 1);
