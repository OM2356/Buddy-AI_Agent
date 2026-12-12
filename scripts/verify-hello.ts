import 'dotenv/config';
import crypto from 'node:crypto';
import { createDbAdapter, runMigrationsOnAdapter } from '../server/db.ts';

async function main() {
  const token = process.argv[2]?.trim().toUpperCase();
  if (!token) {
    console.error('Usage: npm run verify:hello -- HELLO-XXXX');
    process.exit(1);
  }

  const adapter = await createDbAdapter();
  try {
    await runMigrationsOnAdapter(adapter);
    const channel = await adapter.queryOne<{
      id: string;
      user_id: string;
      phone_e164: string;
      status: string;
      hello_token: string;
    }>(`SELECT id, user_id, phone_e164, status, hello_token FROM messaging_channels WHERE hello_token = $1`, [
      token,
    ]);

    if (!channel) {
      console.error(`No messaging channel found for token ${token}`);
      process.exitCode = 1;
      return;
    }

    const now = new Date().toISOString();
    await adapter.execute(
      `UPDATE messaging_channels SET status = 'backend_verified', verified_at = $1 WHERE id = $2`,
      [now, channel.id]
    );
    await adapter.execute(
      `INSERT INTO audit_logs (id, actor_user_id, action, target_type, target_id, metadata_json, created_at)
       VALUES ($1, NULL, 'cli.verify_hello', 'messaging_channel', $2, $3, $4)`,
      [crypto.randomUUID(), channel.id, JSON.stringify({ token }), now]
    );

    console.log(
      JSON.stringify(
        {
          verified: true,
          channelId: channel.id,
          phoneE164: channel.phone_e164,
          status: 'backend_verified',
          verifiedAt: now,
        },
        null,
        2
      )
    );
  } finally {
    await adapter.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
