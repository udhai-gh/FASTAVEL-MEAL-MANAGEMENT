import { Hono } from 'hono';

export interface Env {
  DB: D1Database;
  APP_ENV: string;
  APP_NAME: string;
  TIMEZONE: string;
  CORS_ORIGINS: string;
  JWT_SECRET?: string;
  JWT_REFRESH_SECRET?: string;
}

const app = new Hono<{ Bindings: Env }>();

const healthHandler = async (c: { env: Env; json: (data: unknown, status?: number) => Response }) => {
  try {
    const row = await c.env.DB.prepare('SELECT 1 AS ok').first<{ ok: number }>();
    return c.json({
      success: true,
      data: {
        status: 'healthy',
        database: 'cloudflare-d1',
        d1_connected: row?.ok === 1,
        app: c.env.APP_NAME,
        env: c.env.APP_ENV,
        timezone: c.env.TIMEZONE,
      },
      message: 'Fastavel Worker API is healthy.',
    });
  } catch (err) {
    return c.json(
      {
        success: false,
        error: {
          code: 'DATABASE_UNAVAILABLE',
          message: err instanceof Error ? err.message : 'D1 health check failed.',
        },
      },
      503
    );
  }
};

app.get('/health', healthHandler);
app.get('/api/v1/health', healthHandler);

export default app;
