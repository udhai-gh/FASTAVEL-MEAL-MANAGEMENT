import type { Context, MiddlewareHandler } from 'hono';
import { ApiError, type AppVariables, type Env, type FoodServerRow, type UserRow, type UserRole } from '../types';
import { decodeAccessToken } from '../utils/security';

export async function resolveUserFromToken(c: Context<{ Bindings: Env; Variables: AppVariables }>): Promise<UserRow> {
  const authHeader = c.req.header('Authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    throw new ApiError(401, 'NOT_AUTHENTICATED', 'Authentication credentials were not provided.');
  }

  const payload = await decodeAccessToken(c.env, match[1].trim());
  if (!payload || !payload.sub) {
    throw new ApiError(401, 'INVALID_TOKEN', 'Access token is invalid or expired.');
  }

  const userId = Number(payload.sub);
  const user = await c.env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first<UserRow>();
  if (!user || user.is_active !== 1 || user.account_status !== 'ACTIVE') {
    throw new ApiError(401, 'ACCOUNT_INACTIVE', 'User account is inactive or disabled.');
  }
  return user;
}

export function requireAuth(...allowedRoles: UserRole[]): MiddlewareHandler<{ Bindings: Env; Variables: AppVariables }> {
  return async (c, next) => {
    const user = await resolveUserFromToken(c);
    if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
      throw new ApiError(403, 'FORBIDDEN', 'You do not have permission to access this resource.');
    }
    c.set('user', user);
    await next();
  };
}

export async function getCurrentServer(
  c: Context<{ Bindings: Env; Variables: AppVariables }>
): Promise<FoodServerRow> {
  const authHeader = c.req.header('Authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (match) {
    const payload = await decodeAccessToken(c.env, match[1].trim());
    if (payload && payload.sub && payload.role === 'FOOD_SERVER') {
      const server = await c.env.DB.prepare(
        'SELECT * FROM food_servers WHERE user_id = ? AND is_active = 1'
      )
        .bind(Number(payload.sub))
        .first<FoodServerRow>();
      if (server) return server;
    }
  }

  const fallback = await c.env.DB.prepare(
    'SELECT * FROM food_servers WHERE is_active = 1 ORDER BY id ASC LIMIT 1'
  ).first<FoodServerRow>();
  if (!fallback) {
    throw new ApiError(403, 'SERVER_NOT_FOUND', 'No active food server account available.');
  }
  return fallback;
}
