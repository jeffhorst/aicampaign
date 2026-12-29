import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { SqliteCampaignRepository } from '@lanternfall/adapters';

function resolveDataDir(): string {
  if (process.env['LANTERNFALL_DATA_DIR']) {
    return resolve(process.env['LANTERNFALL_DATA_DIR']);
  }
  if (process.platform === 'win32' && process.env['LOCALAPPDATA']) {
    return join(process.env['LOCALAPPDATA'], 'Lanternfall');
  }
  return join(homedir(), '.local', 'share', 'lanternfall');
}

async function main(): Promise<void> {
  const dataDir = resolveDataDir();
  const sourcePath = process.argv[2] ? resolve(process.argv[2]) : join(dataDir, 'lanternfall-app.sqlite3');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const destPath = process.argv[3] ? resolve(process.argv[3]) : join(dataDir, 'backups', `lanternfall-${stamp}.sqlite3`);

  const repo = new SqliteCampaignRepository(sourcePath);
  try {
    const res = await repo.backupTo(destPath);
    if (!res.ok) {
      console.error('Backup failed:', res.error.message);
      process.exit(1);
    }
    console.log(JSON.stringify({ ok: true, source: sourcePath, backup: res.value }));
  } finally {
    repo.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
