import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SqliteCampaignRepository } from '@lanternfall/adapters';
import { buildServer } from './app.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const workspaceRoot = resolve(__dirname, '..', '..', '..');

function resolveDefaultDataDir(): string {
  if (process.env['LANTERNFALL_DATA_DIR']) {
    return resolve(process.env['LANTERNFALL_DATA_DIR']);
  }
  if (process.platform === 'win32' && process.env['LOCALAPPDATA']) {
    return join(process.env['LOCALAPPDATA'], 'Lanternfall');
  }
  return join(homedir(), '.local', 'share', 'lanternfall');
}

async function main(): Promise<void> {
  const host = process.env['LANTERNFALL_HOST'] ?? '127.0.0.1';
  const port = Number(process.env['LANTERNFALL_PORT'] ?? '4173');
  if (host !== '127.0.0.1' && host !== 'localhost') {
    console.error('Refusing non-loopback bind in Phase 01-09. Set LANTERNFALL_HOST=127.0.0.1.');
    process.exit(1);
  }

  const dataDir = resolveDefaultDataDir();
  const dbPath = join(dataDir, 'lanternfall-app.sqlite3');
  const staticDir = resolve(workspaceRoot, 'apps', 'web', 'dist');

  const repo = new SqliteCampaignRepository(dbPath);
  const app = buildServer({
    repo,
    workspaceRoot,
    staticDir,
    backupDir: join(dataDir, 'backups'),
    host,
    cloudEnabled: false,
    dailyLimitCents: 0,
    monthlyLimitCents: 0,
    localModelConfigured: Boolean(process.env['LANTERNFALL_LOCAL_MODEL_URL']),
    logger: false,
  });

  const shutdown = async () => {
    await app.close();
    repo.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.listen({ host, port });
  console.log(`Lanternfall local tabletop running at http://${host}:${port}`);
  console.log(`SQLite ledger path: ${dbPath}`);
}

main().catch((error) => {
  console.error('Server startup failed:', error);
  process.exit(1);
});
