import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { isGeminiConfigured } from './server/ai.ts';
import { createApp } from './server/app.ts';
import { isJwtSecretConfigured } from './server/auth.ts';
import { getConfiguredDbEngine, getDb } from './server/db.ts';

async function startServer() {
  const app = createApp();
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  app.get('/health', (_req, res) => {
    res.status(200).json({ ok: true, status: 'alive' });
  });

  // Warm DB in dev without crashing startup if SQLite is unavailable or DATABASE_URL is absent
  let dbStatus = getConfiguredDbEngine();
  if (!isProd || process.env.DATABASE_URL?.trim()) {
    try {
      const adapter = await getDb();
      dbStatus = adapter.engine;
    } catch (err) {
      console.warn('Database startup warning:', err instanceof Error ? err.message : String(err));
    }
  }

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api')) {
          return next();
        }
        res.sendFile(path.join(distDir, 'html' === 'html' ? 'index.html' : 'index.html'));
      });
    }
  }

  const authMode = isJwtSecretConfigured() ? 'env-jwt-secret' : 'ephemeral-dev-jwt-secret';
  const aiStatus = isGeminiConfigured() ? 'yes' : 'no';

  app.listen(port, '0.0.0.0', () => {
    console.log(
      `Buddy Elder AI listening on http://0.0.0.0:${port} | db=${dbStatus} | auth=${authMode} | aiConfigured=${aiStatus}`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
