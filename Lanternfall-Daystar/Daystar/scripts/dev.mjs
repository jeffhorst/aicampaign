import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const serverEntry = resolve(root, 'apps', 'server', 'dist', 'index.js');
const viteBin = resolve(root, 'node_modules', 'vite', 'bin', 'vite.js');

if (!existsSync(serverEntry)) {
  console.error('Server build not found at apps/server/dist/index.js. Run `npm run build` first.');
  process.exit(1);
}

if (!existsSync(viteBin)) {
  console.error('Vite binary not found at node_modules/vite/bin/vite.js. Run `npm ci` first.');
  process.exit(1);
}

const server = spawn(process.execPath, [serverEntry], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, LANTERNFALL_HOST: '127.0.0.1', LANTERNFALL_PORT: '4173' },
});

const web = spawn(process.execPath, [viteBin], {
  cwd: resolve(root, 'apps', 'web'),
  stdio: 'inherit',
});

let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  server.kill();
  web.kill();
  process.exit(code);
}

server.on('exit', (code) => {
  if (!stopping) stop(code ?? 0);
});
web.on('exit', (code) => {
  if (!stopping) stop(code ?? 0);
});

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
