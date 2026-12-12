import { Hono } from 'hono';
import { cors } from 'hono/cors';
import adminRouter from './routes/admin';
import authRouter from './routes/auth';
import publicPhotoRouter from './routes/publicPhotoCollection';
import serverRouter from './routes/server';
import studentRouter from './routes/student';
import superAdminRouter from './routes/superAdmin';
import { ApiError, type AppVariables, type Env } from './types';

const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();

const LOCAL_LAN_ORIGIN_RE =
  /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+)(:\d+)?$/;

app.use(
  '*',
  cors({
    origin: (origin, c) => {
      if (!origin) return '';
      const allowed = (c.env.CORS_ORIGINS || '')
        .split(',')
        .map((s: string) => s.trim())
        .filter((s: string) => s && s !== '*');
      if (allowed.includes(origin)) return origin;
      if (c.env.APP_ENV === 'development' && LOCAL_LAN_ORIGIN_RE.test(origin)) {
        return origin;
      }
      return '';
    },
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  })
);

app.onError((err, c) => {
  if (err instanceof ApiError) {
    return c.json(
      {
        success: false,
        error: { code: err.code, message: err.message },
      },
      err.status as 400 | 401 | 403 | 404 | 409 | 410 | 422 | 429 | 500 | 502 | 503
    );
  }
  return c.json(
    {
      success: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected error occurred. Please try again later.',
      },
    },
    500
  );
});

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
app.route('/api/v1/auth', authRouter);
app.route('/api/v1/student', studentRouter);
app.route('/api/v1/server', serverRouter);
app.route('/api/v1/admin', adminRouter);
app.route('/api/v1/super-admin', superAdminRouter);
app.route('/api/v1/public/photo-collection', publicPhotoRouter);

export default app;
