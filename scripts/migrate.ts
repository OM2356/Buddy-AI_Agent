import 'dotenv/config';
import {
  createDbAdapter,
  getDbHealth,
  getMigrationStatusReadOnly,
  runMigrationsOnAdapter,
} from '../server/db.ts';
import { seedDatabase } from '../server/seed.ts';

async function main() {
  const mode = process.argv[2] ?? 'status';
  const adapter = await createDbAdapter();

  try {
    if (mode === 'status') {
      const status = await getMigrationStatusReadOnly(adapter);
      console.log(
        JSON.stringify(
          {
            engine: adapter.engine,
            ...status,
          },
          null,
          2
        )
      );
      return;
    }

    if (mode === 'up') {
      const result = await runMigrationsOnAdapter(adapter);
      await seedDatabase(adapter);
      const health = await getDbHealth(adapter);
      console.log(
        JSON.stringify(
          {
            engine: adapter.engine,
            applied: result.applied,
            skipped: result.skipped,
            tableCount: health.tableCount,
            expectedTableCount: health.expectedTableCount,
            schemaReady: health.schemaReady,
          },
          null,
          2
        )
      );
      return;
    }

    console.error(`Unknown mode "${mode}". Use "status" or "up".`);
    process.exitCode = 1;
  } finally {
    await adapter.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
