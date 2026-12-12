import type { Context, MiddlewareHandler } from 'hono';
import {
  ApiError,
  type AppVariables,
  type CateringRow,
  type Env,
  type FoodServerRow,
  type UserRow,
  type UserRole,
} from '../types';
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

  if (user.role !== 'SUPER_ADMIN') {
    if (!user.catering_id) {
      throw new ApiError(403, 'NO_CATERING_ASSIGNED', 'No Catering company is assigned to this account.');
    }
    const catering = await c.env.DB.prepare('SELECT * FROM caterings WHERE id = ?')
      .bind(user.catering_id)
      .first<CateringRow>();
    if (!catering || catering.is_active !== 1 || catering.status !== 'ACTIVE') {
      throw new ApiError(
        403,
        'CATERING_SUSPENDED',
        'Your Catering company account is currently suspended or inactive.'
      );
    }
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
  const user = await resolveUserFromToken(c);
  if (user.role !== 'FOOD_SERVER') {
    throw new ApiError(403, 'FORBIDDEN', 'Food Server credentials are required.');
  }
  const server = await c.env.DB.prepare(
    'SELECT * FROM food_servers WHERE user_id = ? AND is_active = 1'
  )
    .bind(user.id)
    .first<FoodServerRow>();
  if (!server) {
    throw new ApiError(403, 'SERVER_NOT_FOUND', 'Food Server profile not found or inactive.');
  }
  return server;
}
