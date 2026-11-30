/**
 * Elite Perfumery backend: dashboard API, order capture, payments and texts.
 *
 *   pnpm api          start it (http://localhost:8790); `pnpm dev` proxies /api to it
 *   pnpm admin:user   add or reset a dashboard login
 *
 * Environment (all optional; see server/README.md):
 *   PORT, DATA_DIR, SITE_URL, ADMIN_URL, SITE_ORIGIN, SERVE_SITE,
 *   ARKESEL_API_KEY, SMS_SENDER_ID, PAYSTACK_SECRET_KEY, META_PIXEL_ID, META_ACCESS_TOKEN
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import { secureHeaders } from 'hono/secure-headers';
import { UPLOAD_DIR } from './db';
import { flushQueued } from './notify';
import { adminApi, authApi } from './routes/admin';
import { publicApi, webhooks } from './routes/public';
import { riderApi } from './routes/rider';
import { seedIfEmpty } from './seed';

seedIfEmpty();

const app = new Hono();

app.use('*', secureHeaders({ crossOriginResourcePolicy: 'cross-origin' }));
app.use('/api/*', bodyLimit({ maxSize: 14 * 1024 * 1024, onError: (c) => c.json({ error: 'That upload is too large.' }, 413) }));
if (process.env.SITE_ORIGIN) app.use('/api/public/*', cors({ origin: process.env.SITE_ORIGIN.split(','), allowMethods: ['GET', 'POST'] }));
app.use('/api/admin/*', async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
});

app.route('/api/public', publicApi);
app.route('/api/webhooks', webhooks);
app.route('/api/auth', authApi);
app.route('/api/admin', adminApi);
app.route('/api/rider', riderApi);
app.get('/api/health', (c) => c.json({ ok: true }));

app.use(
  '/uploads/*',
  serveStatic({
    root: UPLOAD_DIR,
    rewriteRequestPath: (p) => p.replace(/^\/uploads/, ''),
    onFound: (_p, c) => c.header('Cache-Control', 'public, max-age=31536000, immutable'),
  })
);

// Optional: serve the built website (dist/) from this same server, so one container runs everything.
const dist = resolve(import.meta.dirname, '..', 'dist');
if (process.env.SERVE_SITE === '1' && existsSync(dist)) {
  app.use('/admin/*', async (c, next) => {
    await next();
    c.header('X-Robots-Tag', 'noindex, nofollow');
  });
  app.use('/*', serveStatic({ root: dist }));
  app.get('/admin', (c) => c.redirect('/admin/'));
}

app.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
  console.error(err);
  return c.json({ error: 'Something went wrong on our side. Please try again.' }, 500);
});
app.notFound((c) => c.json({ error: 'Not found' }, 404));

const port = Number(process.env.PORT ?? 8790);
serve({ fetch: app.fetch, port }, () => {
  console.log(`Elite Perfumery backend on http://localhost:${port}`);
  flushQueued();
});
