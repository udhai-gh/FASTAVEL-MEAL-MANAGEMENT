import { Hono, type Context } from 'hono';
import { requireAuth } from '../middleware/auth';
import { sendOtpEmail } from '../services/email';
import {
  ApiError,
  type AppVariables,
  type Env,
  type FoodServerRow,
  type StudentRow,
  type UserRow,
  type UserRole,
} from '../types';
import {
  createAccessToken,
  createOtpChallengeToken,
  createRefreshToken,
  decodeOtpChallengeToken,
  decodeRefreshToken,
  generateOtp,
  getJwtSecrets,
  hashOtp,
  hashPassword,
  verifyOtpHash,
  verifyPassword,
} from '../utils/security';
import { addMinutesIso, nowUtcIso } from '../utils/time';

const authRouter = new Hono<{ Bindings: Env; Variables: AppVariables }>();

function redirectForRole(role: UserRole): string {
  if (role === 'SUPER_ADMIN') return '/super-admin/dashboard';
  if (role === 'STUDENT') return '/student/dashboard';
  if (role === 'FOOD_SERVER') return '/server/dashboard';
  return '/admin/dashboard';
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!domain) return '***';
  const visible = local.slice(0, 2);
  return `${visible}${'*'.repeat(Math.max(local.length - 2, 2))}@${domain}`;
}

function clientInfo(req: Request): { ip: string | null; ua: string | null } {
  return {
    ip: req.headers.get('CF-Connecting-IP') || req.headers.get('X-Forwarded-For') || null,
    ua: req.headers.get('User-Agent') || null,
  };
}

async function logAudit(
  db: D1Database,
  params: {
    action: string;
    userId?: number | null;
    cateringId?: number | null;
    entityType?: string | null;
    entityId?: string | null;
    ip?: string | null;
    ua?: string | null;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  let cateringId = params.cateringId ?? null;
  if (cateringId === null && params.userId) {
    const uRow = await db
      .prepare('SELECT catering_id FROM users WHERE id = ?')
      .bind(params.userId)
      .first<{ catering_id: number | null }>();
    cateringId = uRow?.catering_id ?? null;
  }
  await db
    .prepare(
      `INSERT INTO audit_logs (catering_id, user_id, action, entity_type, entity_id, ip_address, user_agent, metadata_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      cateringId,
      params.userId ?? null,
      params.action,
      params.entityType ?? null,
      params.entityId ?? null,
      params.ip ?? null,
      params.ua ?? null,
      params.metadata ? JSON.stringify(params.metadata) : null,
      nowUtcIso()
    )
    .run();
}

async function resolveDisplayNameAndValidate(db: D1Database, user: UserRow | null): Promise<string> {
  if (!user || user.is_active !== 1 || user.account_status !== 'ACTIVE') {
    throw new ApiError(403, 'ACCOUNT_INACTIVE', 'Your account is inactive. Please contact the administrator.');
  }
  if (user.role !== 'SUPER_ADMIN') {
    if (!user.catering_id) {
      throw new ApiError(403, 'NO_CATERING_ASSIGNED', 'No Catering company is assigned to this account.');
    }
    const catering = await db
      .prepare('SELECT is_active, status FROM caterings WHERE id = ?')
      .bind(user.catering_id)
      .first<{ is_active: number; status: string }>();
    if (!catering || catering.is_active !== 1 || catering.status !== 'ACTIVE') {
      throw new ApiError(
        403,
        'CATERING_SUSPENDED',
        'Your Catering company account is currently suspended or inactive.'
      );
    }
  }
  if (user.role === 'STUDENT') {
    const st = await db.prepare('SELECT * FROM students WHERE user_id = ?').bind(user.id).first<StudentRow>();
    if (!st || st.is_active !== 1 || st.account_status !== 'ACTIVE') {
      throw new ApiError(403, 'ACCOUNT_INACTIVE', 'Student account is inactive.');
    }
    return st.name;
  }
  if (user.role === 'FOOD_SERVER') {
    const srv = await db.prepare('SELECT * FROM food_servers WHERE user_id = ?').bind(user.id).first<FoodServerRow>();
    if (!srv || srv.is_active !== 1) {
      throw new ApiError(403, 'ACCOUNT_INACTIVE', 'Food server account is inactive.');
    }
    return srv.name;
  }
  return user.username;
}

async function issueTokens(
  env: Env,
  user: UserRow,
  displayName: string,
  extra?: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const accessToken = await createAccessToken(env, user.id, user.role, user.username);
  const refreshToken = await createRefreshToken(env, user.id, user.role, user.username);
  const expireMinutes = Number(env.ACCESS_TOKEN_EXPIRE_MINUTES || '30');

  let cateringName: string | null = null;
  if (user.catering_id) {
    const cat = await env.DB.prepare('SELECT name FROM caterings WHERE id = ?')
      .bind(user.catering_id)
      .first<{ name: string }>();
    cateringName = cat?.name ?? null;
  }

  const data: Record<string, unknown> = {
    otp_required: false,
    access_token: accessToken,
    refresh_token: refreshToken,
    token_type: 'bearer',
    user_id: user.id,
    role: user.role,
    catering_id: user.catering_id ?? null,
    catering_name: cateringName,
    username: user.username,
    email: user.email,
    name: displayName,
    account_status: user.account_status,
    first_login_completed: user.first_login_completed === 1,
    is_active: user.is_active === 1,
    redirect_to: redirectForRole(user.role),
    expires_in_minutes: expireMinutes,
  };

  if (user.role === 'STUDENT') {
    const st = await env.DB.prepare('SELECT * FROM students WHERE user_id = ?').bind(user.id).first<StudentRow>();
    if (st) {
      Object.assign(data, {
        student_id: st.student_id,
        email: st.email,
        department: st.department,
        hostel_name: st.hostel_name,
        food_category: st.food_category,
        first_login_completed: st.first_login_completed === 1,
        account_status: st.account_status,
      });
    }
  } else if (user.role === 'FOOD_SERVER') {
    const srv = await env.DB.prepare('SELECT * FROM food_servers WHERE user_id = ?')
      .bind(user.id)
      .first<FoodServerRow>();
    if (srv) {
      Object.assign(data, {
        server_code: srv.server_code,
        email: srv.email,
        counter_name: srv.counter_name,
      });
    }
  }

  if (extra) Object.assign(data, extra);
  return data;
}

async function createAndSendOtp(
  env: Env,
  user: UserRow,
  purpose: 'LOGIN' | 'PASSWORD_RESET'
): Promise<{ otpId: number; challengeToken: string }> {
  const nowIso = nowUtcIso();
  await env.DB.prepare(
    'UPDATE otp_verifications SET invalidated = 1 WHERE user_id = ? AND purpose = ? AND verified = 0 AND invalidated = 0'
  )
    .bind(user.id, purpose)
    .run();

  const rawOtp = generateOtp();
  const { rawAccessSecret } = getJwtSecrets(env);
  const otpHash = await hashOtp(rawOtp, rawAccessSecret);
  const expiryMins = Number(env.OTP_EXPIRY_MINUTES || '5');
  const expiresAt = addMinutesIso(expiryMins);

  let studentDbId: number | null = null;
  if (user.role === 'STUDENT') {
    const st = await env.DB.prepare('SELECT id FROM students WHERE user_id = ?').bind(user.id).first<{ id: number }>();
    studentDbId = st?.id ?? null;
  }

  const insertRes = await env.DB.prepare(
    `INSERT INTO otp_verifications (user_id, student_id, purpose, otp_hash, expires_at, attempts, verified, invalidated, created_at)
     VALUES (?, ?, ?, ?, ?, 0, 0, 0, ?)`
  )
    .bind(user.id, studentDbId, purpose, otpHash, expiresAt, nowIso)
    .run();

  if (!user.email?.trim()) {
    throw new ApiError(
      422,
      'EMAIL_NOT_CONFIGURED',
      'No email address is registered for this account. Please contact your administrator.'
    );
  }
  const otpId = Number(insertRes.meta.last_row_id);
  await sendOtpEmail(env, user.email.trim(), rawOtp, purpose);
  const challengeToken = await createOtpChallengeToken(env, user.id, user.role, otpId, purpose);
  return { otpId, challengeToken };
}

async function consumeOtpRecord(
  env: Env,
  challengeToken: string,
  otp: string,
  expectedPurpose: 'LOGIN' | 'PASSWORD_RESET',
  ip: string | null,
  ua: string | null
): Promise<{ user: UserRow; displayName: string }> {
  const payload = await decodeOtpChallengeToken(env, challengeToken);
  if (!payload || (payload.purpose || 'LOGIN') !== expectedPurpose) {
    throw new ApiError(401, 'INVALID_CHALLENGE', 'OTP session expired or invalid. Please try again.');
  }

  const userId = Number(payload.sub);
  const otpId = Number(payload.otp_id);
  const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first<UserRow>();
  const displayName = await resolveDisplayNameAndValidate(env.DB, user);
  const activeUser = user!;

  const otpRec = await env.DB.prepare(
    'SELECT * FROM otp_verifications WHERE otp_id = ? AND user_id = ? AND purpose = ?'
  )
    .bind(otpId, activeUser.id, expectedPurpose)
    .first<{
      otp_id: number;
      otp_hash: string;
      expires_at: string;
      attempts: number;
      verified: number;
      invalidated: number;
    }>();

  if (!otpRec || otpRec.invalidated === 1) {
    throw new ApiError(400, 'OTP_INVALIDATED', 'This OTP is no longer valid. Please request a new OTP.');
  }
  if (otpRec.verified === 1) {
    throw new ApiError(400, 'OTP_ALREADY_USED', 'This OTP has already been used. Please sign in again.');
  }
  if (otpRec.expires_at < nowUtcIso()) {
    throw new ApiError(410, 'OTP_EXPIRED', 'OTP expired. Please request a new OTP.');
  }

  const maxAttempts = Number(env.OTP_MAX_ATTEMPTS || '5');
  if (otpRec.attempts >= maxAttempts) {
    await env.DB.prepare('UPDATE otp_verifications SET invalidated = 1 WHERE otp_id = ?').bind(otpRec.otp_id).run();
    throw new ApiError(429, 'TOO_MANY_ATTEMPTS', 'Too many incorrect attempts. Please request a new OTP.');
  }

  const { rawAccessSecret } = getJwtSecrets(env);
  const validOtp = await verifyOtpHash(otp, otpRec.otp_hash, rawAccessSecret);
  if (!validOtp) {
    const nextAttempts = otpRec.attempts + 1;
    const remaining = maxAttempts - nextAttempts;
    if (remaining <= 0) {
      await env.DB.prepare('UPDATE otp_verifications SET attempts = ?, invalidated = 1 WHERE otp_id = ?')
        .bind(nextAttempts, otpRec.otp_id)
        .run();
      await logAudit(env.DB, {
        action: 'OTP_LOCKED',
        userId: activeUser.id,
        entityType: 'OTPVerification',
        entityId: String(otpRec.otp_id),
        ip,
        ua,
        metadata: { purpose: expectedPurpose },
      });
      throw new ApiError(429, 'TOO_MANY_ATTEMPTS', 'Too many incorrect attempts. Please request a new OTP.');
    }
    await env.DB.prepare('UPDATE otp_verifications SET attempts = ? WHERE otp_id = ?')
      .bind(nextAttempts, otpRec.otp_id)
      .run();
    throw new ApiError(
      401,
      'INVALID_OTP',
      `Invalid OTP. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`
    );
  }

  await env.DB.prepare('UPDATE otp_verifications SET verified = 1 WHERE otp_id = ?').bind(otpRec.otp_id).run();
  return { user: activeUser, displayName };
}

async function handleLogin(
  env: Env,
  username: string,
  password: string,
  expectedRole: UserRole | null,
  req: Request
): Promise<Record<string, unknown>> {
  const { ip, ua } = clientInfo(req);
  const clean = username.trim();
  const lower = clean.toLowerCase();

  const candidateUsers: UserRow[] = [];
  const seenIds = new Set<number>();
  const directMatches = await env.DB.prepare(
    'SELECT * FROM users WHERE LOWER(username) = ? OR LOWER(email) = ? ORDER BY id ASC'
  )
    .bind(lower, lower)
    .all<UserRow>();
  for (const row of directMatches.results) {
    if (!seenIds.has(row.id)) {
      seenIds.add(row.id);
      candidateUsers.push(row);
    }
  }
  if (!expectedRole || expectedRole === 'STUDENT') {
    const stMatches = await env.DB.prepare('SELECT user_id FROM students WHERE UPPER(student_id) = ?')
      .bind(clean.toUpperCase())
      .all<{ user_id: number }>();
    for (const stMatch of stMatches.results) {
      if (!seenIds.has(stMatch.user_id)) {
        const uRow = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(stMatch.user_id).first<UserRow>();
        if (uRow) {
          seenIds.add(uRow.id);
          candidateUsers.push(uRow);
        }
      }
    }
  }

  let user: UserRow | null = candidateUsers[0] ?? null;
  let passwordValid = false;
  let needsUpgrade = false;
  for (const cand of candidateUsers) {
    let matched = false;
    let upgrade = false;
    if (cand.role === 'STUDENT') {
      const st = await env.DB.prepare('SELECT password_hash FROM students WHERE user_id = ?')
        .bind(cand.id)
        .first<{ password_hash: string }>();
      const primaryHash = cand.password_hash;
      const resPrimary = await verifyPassword(password, primaryHash);
      if (resPrimary.valid) {
        matched = true;
        upgrade = resPrimary.needsUpgrade;
      } else if (st?.password_hash && st.password_hash !== primaryHash) {
        const resStudent = await verifyPassword(password, st.password_hash);
        matched = resStudent.valid;
        upgrade = resStudent.needsUpgrade;
      }
    } else {
      const res = await verifyPassword(password, cand.password_hash);
      matched = res.valid;
      upgrade = res.needsUpgrade;
    }
    if (matched) {
      user = cand;
      passwordValid = true;
      needsUpgrade = upgrade;
      break;
    }
  }

  if (!user || !passwordValid) {
    await logAudit(env.DB, {
      action: 'LOGIN_FAILED',
      userId: user?.id ?? null,
      ip,
      ua,
      metadata: { username: clean, expected_role: expectedRole },
    });
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid username or password.');
  }

  if (expectedRole && user.role !== expectedRole) {
    await logAudit(env.DB, {
      action: 'LOGIN_ROLE_MISMATCH',
      userId: user.id,
      ip,
      ua,
      metadata: { actual_role: user.role, expected_role: expectedRole },
    });
    throw new ApiError(403, 'ROLE_MISMATCH', 'Please sign in through your assigned role portal.');
  }

  // Option A: transparent progressive upgrade of legacy bcrypt hash -> Web Crypto PBKDF2-SHA256
  if (needsUpgrade) {
    const upgradedHash = await hashPassword(password);
    const nowIso = nowUtcIso();
    await env.DB.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
      .bind(upgradedHash, nowIso, user.id)
      .run();
    if (user.role === 'STUDENT') {
      await env.DB.prepare('UPDATE students SET password_hash = ?, updated_at = ? WHERE user_id = ?')
        .bind(upgradedHash, nowIso, user.id)
        .run();
    }
    user.password_hash = upgradedHash;
  }

  const displayName = await resolveDisplayNameAndValidate(env.DB, user);
  const hasValidEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test((user.email || '').trim());

  let requireOtp = false;
  if (user.role === 'SUPER_ADMIN') {
    requireOtp = true;
  } else if (user.role === 'STUDENT') {
    requireOtp = hasValidEmail;
  } else if (user.role === 'ADMIN' || user.role === 'FOOD_SERVER') {
    if (hasValidEmail && user.catering_id) {
      const otpSetting = await env.DB.prepare(
        'SELECT setting_value FROM platform_settings WHERE setting_key = ?'
      )
        .bind(`catering_${user.catering_id}_staff_otp_enabled`)
        .first<{ setting_value: string }>();
      requireOtp = otpSetting?.setting_value === '1';
    }
  }

  if (!requireOtp) {
    const nowIso = nowUtcIso();
    const wasFirstLogin = user.first_login_completed !== 1;
    await env.DB.prepare(
      'UPDATE users SET first_login_completed = 1, last_login_at = ?, updated_at = ? WHERE id = ?'
    )
      .bind(nowIso, nowIso, user.id)
      .run();
    if (user.role === 'STUDENT') {
      await env.DB.prepare('UPDATE students SET first_login_completed = 1, updated_at = ? WHERE user_id = ?')
        .bind(nowIso, user.id)
        .run();
    }
    user.first_login_completed = 1;
    await logAudit(env.DB, {
      action: wasFirstLogin ? 'LOGIN_SUCCESS_FIRST_LOGIN' : 'LOGIN_SUCCESS',
      userId: user.id,
      entityType: 'User',
      entityId: String(user.id),
      ip,
      ua,
      metadata: { role: user.role, username: user.username, otp_skipped: true },
    });
    return issueTokens(env, user, displayName, { first_login: wasFirstLogin });
  }

  const { otpId, challengeToken } = await createAndSendOtp(env, user, 'LOGIN');
  await logAudit(env.DB, {
    action: 'LOGIN_OTP_SENT',
    userId: user.id,
    entityType: 'OTPVerification',
    entityId: String(otpId),
    ip,
    ua,
    metadata: { role: user.role, username: user.username },
  });
  return {
    otp_required: true,
    challenge_token: challengeToken,
    username: user.username,
    role: user.role,
    masked_email: maskEmail(user.email),
    expires_in_seconds: Number(env.OTP_EXPIRY_MINUTES || '5') * 60,
    cooldown_seconds: Number(env.OTP_RESEND_COOLDOWN_SECONDS || '60'),
    message: 'OTP sent successfully.',
  };
}

authRouter.post('/login', async (c) => {
  const body = await c.req.json<{ username?: string; password?: string }>();
  if (!body.username?.trim() || !body.password) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Username and password are required.');
  }
  const data = await handleLogin(c.env, body.username, body.password, null, c.req.raw);
  return c.json({ success: true, data, message: (data.message as string) || 'Login successful.' });
});

authRouter.post('/student/login', async (c) => {
  const body = await c.req.json<{ username?: string; password?: string }>();
  if (!body.username?.trim() || !body.password) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Username and password are required.');
  }
  const data = await handleLogin(c.env, body.username, body.password, 'STUDENT', c.req.raw);
  return c.json({ success: true, data, message: (data.message as string) || 'Student login successful.' });
});

authRouter.post('/server/login', async (c) => {
  const body = await c.req.json<{ username?: string; password?: string }>();
  if (!body.username?.trim() || !body.password) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Username and password are required.');
  }
  const data = await handleLogin(c.env, body.username, body.password, 'FOOD_SERVER', c.req.raw);
  return c.json({ success: true, data, message: (data.message as string) || 'Food server login successful.' });
});

authRouter.post('/admin/login', async (c) => {
  const body = await c.req.json<{ username?: string; password?: string }>();
  if (!body.username?.trim() || !body.password) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Username and password are required.');
  }
  const data = await handleLogin(c.env, body.username, body.password, 'ADMIN', c.req.raw);
  return c.json({ success: true, data, message: (data.message as string) || 'Admin login successful.' });
});

const verifyOtpHandler = async (c: Context<{ Bindings: Env; Variables: AppVariables }>) => {
  const body = await c.req.json<{ challenge_token?: string; otp?: string }>();
  if (!body.challenge_token || !body.otp || !/^\d{6}$/.test(body.otp.trim())) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Valid challenge_token and 6-digit OTP are required.');
  }
  const { ip, ua } = clientInfo(c.req.raw);
  const { user, displayName } = await consumeOtpRecord(c.env, body.challenge_token, body.otp, 'LOGIN', ip, ua);
  const nowIso = nowUtcIso();
  const wasFirstLogin = user.first_login_completed !== 1;
  await c.env.DB.prepare('UPDATE users SET first_login_completed = 1, last_login_at = ?, updated_at = ? WHERE id = ?')
    .bind(nowIso, nowIso, user.id)
    .run();
  if (user.role === 'STUDENT') {
    await c.env.DB.prepare('UPDATE students SET first_login_completed = 1, updated_at = ? WHERE user_id = ?')
      .bind(nowIso, user.id)
      .run();
  }
  user.first_login_completed = 1;
  await logAudit(c.env.DB, {
    action: 'LOGIN_OTP_VERIFIED',
    userId: user.id,
    entityType: 'User',
    entityId: String(user.id),
    ip,
    ua,
    metadata: { role: user.role, username: user.username, first_login: wasFirstLogin },
  });
  const data = await issueTokens(c.env, user, displayName, { first_login: wasFirstLogin });
  return c.json({ success: true, data, message: 'OTP verified. Login successful.' });
};

authRouter.post('/verify-otp', verifyOtpHandler);
authRouter.post('/student/verify-otp', verifyOtpHandler);

const resendOtpHandler = async (c: Context<{ Bindings: Env; Variables: AppVariables }>) => {
  const body = await c.req.json<{ challenge_token?: string }>();
  if (!body.challenge_token) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'challenge_token is required.');
  }
  const payload = await decodeOtpChallengeToken(c.env, body.challenge_token);
  if (!payload || !payload.sub) {
    throw new ApiError(401, 'INVALID_CHALLENGE', 'OTP session expired or invalid. Please sign in again.');
  }
  const user = await c.env.DB.prepare('SELECT * FROM users WHERE id = ?')
    .bind(Number(payload.sub))
    .first<UserRow>();
  await resolveDisplayNameAndValidate(c.env.DB, user);
  const purpose = (payload.purpose === 'PASSWORD_RESET' ? 'PASSWORD_RESET' : 'LOGIN') as
    | 'LOGIN'
    | 'PASSWORD_RESET';
  const { challengeToken } = await createAndSendOtp(c.env, user!, purpose);
  return c.json({
    success: true,
    data: {
      challenge_token: challengeToken,
      masked_email: maskEmail(user!.email),
      expires_in_seconds: Number(c.env.OTP_EXPIRY_MINUTES || '5') * 60,
      cooldown_seconds: Number(c.env.OTP_RESEND_COOLDOWN_SECONDS || '60'),
      message: 'OTP sent successfully.',
    },
    message: 'OTP sent successfully.',
  });
};

authRouter.post('/resend-otp', resendOtpHandler);
authRouter.post('/student/resend-otp', resendOtpHandler);

authRouter.post('/forgot-password', async (c) => {
  const body = await c.req.json<{ username?: string }>();
  const cleanId = body.username?.trim();
  if (!cleanId) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Username or email is required.');
  }
  const lower = cleanId.toLowerCase();
  const user = await envLookupUser(c.env.DB, cleanId, lower);
  if (!user) {
    throw new ApiError(404, 'USER_NOT_FOUND', 'No account found with that username or email.');
  }
  await resolveDisplayNameAndValidate(c.env.DB, user);
  const { ip, ua } = clientInfo(c.req.raw);
  const { otpId, challengeToken } = await createAndSendOtp(c.env, user, 'PASSWORD_RESET');
  await logAudit(c.env.DB, {
    action: 'PASSWORD_RESET_OTP_SENT',
    userId: user.id,
    entityType: 'OTPVerification',
    entityId: String(otpId),
    ip,
    ua,
    metadata: { role: user.role, username: user.username },
  });
  return c.json({
    success: true,
    data: {
      challenge_token: challengeToken,
      username: user.username,
      masked_email: maskEmail(user.email),
      expires_in_seconds: Number(c.env.OTP_EXPIRY_MINUTES || '5') * 60,
      cooldown_seconds: Number(c.env.OTP_RESEND_COOLDOWN_SECONDS || '60'),
      message: 'Password reset OTP sent to your registered email.',
    },
    message: 'Password reset OTP sent to your registered email.',
  });
});

authRouter.post('/reset-password', async (c) => {
  const body = await c.req.json<{ challenge_token?: string; otp?: string; new_password?: string }>();
  if (!body.challenge_token || !body.otp || !/^\d{6}$/.test(body.otp.trim())) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Valid challenge_token and 6-digit OTP are required.');
  }
  if (!body.new_password || body.new_password.length < 6 || body.new_password.length > 128) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'New password must be between 6 and 128 characters.');
  }
  const { ip, ua } = clientInfo(c.req.raw);
  const { user } = await consumeOtpRecord(c.env, body.challenge_token, body.otp, 'PASSWORD_RESET', ip, ua);
  const newHash = await hashPassword(body.new_password);
  const nowIso = nowUtcIso();

  await c.env.DB.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
    .bind(newHash, nowIso, user.id)
    .run();
  if (user.role === 'STUDENT') {
    await c.env.DB.prepare('UPDATE students SET password_hash = ?, updated_at = ? WHERE user_id = ?')
      .bind(newHash, nowIso, user.id)
      .run();
  }
  await logAudit(c.env.DB, {
    action: 'PASSWORD_RESET_COMPLETED',
    userId: user.id,
    entityType: 'User',
    entityId: String(user.id),
    ip,
    ua,
    metadata: { role: user.role, username: user.username },
  });
  return c.json({
    success: true,
    data: { username: user.username, reset: true },
    message: 'Password reset successful. Please log in with your new password.',
  });
});

authRouter.post('/refresh', async (c) => {
  const body = await c.req.json<{ refresh_token?: string }>();
  if (!body.refresh_token) {
    throw new ApiError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token is invalid or expired.');
  }
  const payload = await decodeRefreshToken(c.env, body.refresh_token);
  if (!payload || !payload.sub) {
    throw new ApiError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token is invalid or expired.');
  }
  const jti = typeof payload.jti === 'string' ? payload.jti : null;
  if (jti) {
    const revoked = await c.env.DB.prepare('SELECT id FROM revoked_refresh_tokens WHERE jti = ?')
      .bind(jti)
      .first<{ id: number }>();
    if (revoked) {
      throw new ApiError(401, 'TOKEN_REVOKED', 'Session has been signed out.');
    }
  }

  const user = await c.env.DB.prepare('SELECT * FROM users WHERE id = ?')
    .bind(Number(payload.sub))
    .first<UserRow>();
  if (!user || user.is_active !== 1 || user.account_status !== 'ACTIVE') {
    throw new ApiError(401, 'ACCOUNT_INACTIVE', 'User account is inactive.');
  }
  if (jti) {
    await c.env.DB.prepare('INSERT OR IGNORE INTO revoked_refresh_tokens (jti, user_id, revoked_at) VALUES (?, ?, ?)')
      .bind(jti, user.id, nowUtcIso())
      .run();
  }
  const displayName = await resolveDisplayNameAndValidate(c.env.DB, user);
  const data = await issueTokens(c.env, user, displayName);
  return c.json({ success: true, data, message: 'Token refreshed.' });
});

authRouter.post('/change-password', requireAuth(), async (c) => {
  const body = await c.req.json<{ current_password?: string; new_password?: string }>();
  if (!body.current_password || !body.new_password || body.new_password.length < 6 || body.new_password.length > 128) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Current password and new password (6–128 chars) are required.');
  }
  const user = c.get('user');
  const check = await verifyPassword(body.current_password, user.password_hash);
  if (!check.valid) {
    throw new ApiError(401, 'INVALID_CURRENT_PASSWORD', 'Current password is incorrect.');
  }
  const newHash = await hashPassword(body.new_password);
  const nowIso = nowUtcIso();
  await c.env.DB.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
    .bind(newHash, nowIso, user.id)
    .run();
  if (user.role === 'STUDENT') {
    await c.env.DB.prepare('UPDATE students SET password_hash = ?, updated_at = ? WHERE user_id = ?')
      .bind(newHash, nowIso, user.id)
      .run();
  }
  const { ip, ua } = clientInfo(c.req.raw);
  await logAudit(c.env.DB, {
    action: 'PASSWORD_CHANGED',
    userId: user.id,
    entityType: 'User',
    entityId: String(user.id),
    ip,
    ua,
    metadata: { role: user.role, username: user.username },
  });
  return c.json({
    success: true,
    data: { username: user.username, changed: true },
    message: 'Password updated successfully.',
  });
});

authRouter.post('/logout', requireAuth(), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { refresh_token?: string | null };
  const user = c.get('user');
  if (body?.refresh_token) {
    const payload = await decodeRefreshToken(c.env, body.refresh_token);
    if (payload && typeof payload.jti === 'string') {
      await c.env.DB.prepare('INSERT OR IGNORE INTO revoked_refresh_tokens (jti, user_id, revoked_at) VALUES (?, ?, ?)')
        .bind(payload.jti, user.id, nowUtcIso())
        .run();
    }
  }
  await logAudit(c.env.DB, { action: 'LOGOUT', userId: user.id });
  return c.json({ success: true, data: { logged_out: true }, message: 'Logged out successfully.' });
});

authRouter.get('/me', requireAuth(), async (c) => {
  const user = c.get('user');
  let cateringName: string | null = null;
  if (user.catering_id) {
    const cat = await c.env.DB.prepare('SELECT name FROM caterings WHERE id = ?')
      .bind(user.catering_id)
      .first<{ name: string }>();
    cateringName = cat?.name ?? null;
  }
  const profile: Record<string, unknown> = {
    user_id: user.id,
    username: user.username,
    email: user.email,
    role: user.role,
    catering_id: user.catering_id ?? null,
    catering_name: cateringName,
    account_status: user.account_status,
    first_login_completed: user.first_login_completed === 1,
    is_active: user.is_active === 1,
    name: user.username,
    redirect_to: redirectForRole(user.role),
  };
  if (user.role === 'STUDENT') {
    const st = await c.env.DB.prepare('SELECT * FROM students WHERE user_id = ?').bind(user.id).first<StudentRow>();
    if (st) {
      Object.assign(profile, {
        student_id: st.student_id,
        email: st.email,
        name: st.name,
        department: st.department,
        hostel_name: st.hostel_name,
        food_category: st.food_category,
        first_login_completed: st.first_login_completed === 1,
        account_status: st.account_status,
      });
    }
  } else if (user.role === 'FOOD_SERVER') {
    const srv = await c.env.DB.prepare('SELECT * FROM food_servers WHERE user_id = ?')
      .bind(user.id)
      .first<FoodServerRow>();
    if (srv) {
      Object.assign(profile, {
        server_code: srv.server_code,
        email: srv.email,
        name: srv.name,
        counter_name: srv.counter_name,
      });
    }
  }
  return c.json({ success: true, data: profile, message: 'Profile retrieved.' });
});

async function envLookupUser(db: D1Database, cleanId: string, lower: string): Promise<UserRow | null> {
  let user = await db.prepare('SELECT * FROM users WHERE LOWER(username) = ?').bind(lower).first<UserRow>();
  if (!user) {
    const st = await db
      .prepare('SELECT user_id FROM students WHERE UPPER(student_id) = ?')
      .bind(cleanId.toUpperCase())
      .first<{ user_id: number }>();
    if (st) {
      user = await db.prepare('SELECT * FROM users WHERE id = ?').bind(st.user_id).first<UserRow>();
    }
  }
  if (!user) {
    user = await db.prepare('SELECT * FROM users WHERE LOWER(email) = ?').bind(lower).first<UserRow>();
  }
  return user;
}

export default authRouter;
