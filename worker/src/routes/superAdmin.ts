import { Hono } from 'hono';
import { requireAuth } from '../middleware/auth';
import { ensureDefaultConfigs } from '../services/meal';
import { ApiError, type AppVariables, type CateringRow, type Env } from '../types';
import { hashPassword } from '../utils/security';
import { getKolkataDateAndTime, nowUtcIso } from '../utils/time';

const superAdminRouter = new Hono<{ Bindings: Env; Variables: AppVariables }>();
superAdminRouter.use('*', requireAuth('SUPER_ADMIN'));

const CODE_RE = /^[A-Za-z0-9_-]{2,40}$/;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

async function seedCateringDefaults(db: D1Database, cateringId: number) {
  await ensureDefaultConfigs(db, cateringId);
  const nowIso = nowUtcIso();
  for (const dept of [
    'Computer Science and Engineering',
    'Information Technology',
    'Electronics and Communication Engineering',
    'Electrical and Electronics Engineering',
    'Mechanical Engineering',
  ]) {
    await db
      .prepare('INSERT OR IGNORE INTO departments (catering_id, name, is_active, created_at) VALUES (?, ?, 1, ?)')
      .bind(cateringId, dept, nowIso)
      .run();
  }
  const years = ['1st Year', '2nd Year', '3rd Year', '4th Year'];
  for (let i = 0; i < years.length; i++) {
    await db
      .prepare(
        'INSERT OR IGNORE INTO academic_years (catering_id, name, sort_order, is_active, created_at) VALUES (?, ?, ?, 1, ?)'
      )
      .bind(cateringId, years[i], i + 1, nowIso)
      .run();
  }
  for (const hostel of ['H BLOCK', 'J BLOCK', 'K BLOCK']) {
    await db
      .prepare('INSERT OR IGNORE INTO hostels (catering_id, name, is_active, created_at) VALUES (?, ?, 1, ?)')
      .bind(cateringId, hostel, nowIso)
      .run();
  }
}

superAdminRouter.get('/dashboard', async (c) => {
  const { dateStr } = getKolkataDateAndTime();
  const [catStats, stuStats, srvStats, todayCols, cateringBreakdown] = await Promise.all([
    c.env.DB.prepare(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN is_active = 1 AND status = 'ACTIVE' THEN 1 ELSE 0 END) AS active,
         SUM(CASE WHEN status = 'SUSPENDED' OR is_active = 0 THEN 1 ELSE 0 END) AS suspended
       FROM caterings`
    ).first<{ total: number; active: number | null; suspended: number | null }>(),
    c.env.DB.prepare('SELECT COUNT(*) AS total FROM students').first<{ total: number }>(),
    c.env.DB.prepare('SELECT COUNT(*) AS total FROM food_servers').first<{ total: number }>(),
    c.env.DB.prepare(
      `SELECT COUNT(*) AS total
       FROM meal_collections mc
       JOIN meal_sessions ms ON ms.id = mc.meal_session_id
       WHERE ms.session_date = ?`
    )
      .bind(dateStr)
      .first<{ total: number }>(),
    c.env.DB.prepare(
      `SELECT c.id, c.code, c.name, c.status, c.is_active,
              (SELECT COUNT(*) FROM students s WHERE s.catering_id = c.id) AS student_count,
              (SELECT COUNT(*) FROM food_servers f WHERE f.catering_id = c.id) AS server_count,
              (SELECT COUNT(*) FROM catering_admins a WHERE a.catering_id = c.id) AS admin_count
       FROM caterings c
       ORDER BY c.id ASC`
    ).all<{
      id: number;
      code: string;
      name: string;
      status: string;
      is_active: number;
      student_count: number;
      server_count: number;
      admin_count: number;
    }>(),
  ]);

  return c.json({
    success: true,
    data: {
      total_caterings: catStats?.total ?? 0,
      active_caterings: catStats?.active ?? 0,
      suspended_caterings: catStats?.suspended ?? 0,
      total_students: stuStats?.total ?? 0,
      total_servers: srvStats?.total ?? 0,
      today_meals_collected: todayCols?.total ?? 0,
      caterings: cateringBreakdown.results.map((r) => ({
        ...r,
        is_active: r.is_active === 1,
      })),
    },
    message: 'Super Admin dashboard loaded.',
  });
});

superAdminRouter.get('/caterings', async (c) => {
  const rows = await c.env.DB.prepare(
    `SELECT c.*,
            (SELECT COUNT(*) FROM students s WHERE s.catering_id = c.id) AS student_count,
            (SELECT COUNT(*) FROM food_servers f WHERE f.catering_id = c.id) AS server_count,
            (SELECT COUNT(*) FROM catering_admins a WHERE a.catering_id = c.id) AS admin_count
     FROM caterings c
     ORDER BY c.id ASC`
  ).all<CateringRow & { student_count: number; server_count: number; admin_count: number }>();

  return c.json({
    success: true,
    data: rows.results.map((r) => ({
      ...r,
      is_active: r.is_active === 1,
    })),
    message: 'Caterings loaded.',
  });
});

superAdminRouter.post('/caterings', async (c) => {
  const admin = c.get('user');
  const body = await c.req.json<{
    code?: string;
    name?: string;
    contact_email?: string;
    contact_phone?: string;
    address?: string;
  }>();
  const code = (body.code || '').trim().toUpperCase();
  const name = (body.name || '').trim();
  if (!CODE_RE.test(code)) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Catering code must be 2–40 alphanumeric/dash/underscore chars.');
  }
  if (name.length < 2 || name.length > 160) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Catering name must be 2–160 characters.');
  }
  const dup = await c.env.DB.prepare('SELECT id FROM caterings WHERE UPPER(code) = ?').bind(code).first();
  if (dup) throw new ApiError(409, 'DUPLICATE_CATERING', `Catering code '${code}' already exists.`);

  const nowIso = nowUtcIso();
  const ins = await c.env.DB.prepare(
    `INSERT INTO caterings (code, name, contact_email, contact_phone, address, status, is_active, settings_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'ACTIVE', 1, '{}', ?, ?)`
  )
    .bind(
      code,
      name,
      (body.contact_email || '').trim().toLowerCase(),
      (body.contact_phone || '').trim(),
      (body.address || '').trim(),
      nowIso,
      nowIso
    )
    .run();
  const cateringId = Number(ins.meta.last_row_id);
  await seedCateringDefaults(c.env.DB, cateringId);

  await c.env.DB.prepare(
    `INSERT INTO audit_logs (user_id, catering_id, action, entity_type, entity_id, metadata_json, created_at)
     VALUES (?, ?, 'CATERING_CREATED', 'Catering', ?, ?, ?)`
  )
    .bind(admin.id, cateringId, String(cateringId), JSON.stringify({ code, name }), nowIso)
    .run();

  const created = await c.env.DB.prepare('SELECT * FROM caterings WHERE id = ?').bind(cateringId).first<CateringRow>();
  return c.json({
    success: true,
    data: created ? { ...created, is_active: created.is_active === 1 } : { id: cateringId, code, name },
    message: `Catering '${name}' created.`,
  });
});

superAdminRouter.put('/caterings/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const existing = await c.env.DB.prepare('SELECT * FROM caterings WHERE id = ?').bind(id).first<CateringRow>();
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Catering not found.');

  const body = await c.req.json<{
    code?: string;
    name?: string;
    contact_email?: string;
    contact_phone?: string;
    address?: string;
    status?: string;
    is_active?: boolean;
  }>();
  let code = existing.code;
  if (body.code !== undefined) {
    const nextCode = body.code.trim().toUpperCase();
    if (!CODE_RE.test(nextCode)) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'Catering code must be 2–40 alphanumeric/dash/underscore chars.');
    }
    if (nextCode !== existing.code) {
      const dup = await c.env.DB.prepare('SELECT id FROM caterings WHERE UPPER(code) = ? AND id != ?')
        .bind(nextCode, id)
        .first();
      if (dup) throw new ApiError(409, 'DUPLICATE_CATERING', `Catering code '${nextCode}' already exists.`);
    }
    code = nextCode;
  }
  const name = body.name !== undefined ? body.name.trim() : existing.name;
  if (name.length < 2 || name.length > 160) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Catering name must be 2–160 characters.');
  }
  const status = (body.status || existing.status).toUpperCase();
  const isActive = body.is_active !== undefined ? (body.is_active ? 1 : 0) : status === 'ACTIVE' ? 1 : 0;
  const nowIso = nowUtcIso();

  await c.env.DB.prepare(
    `UPDATE caterings SET code = ?, name = ?, contact_email = ?, contact_phone = ?, address = ?, status = ?, is_active = ?, updated_at = ? WHERE id = ?`
  )
    .bind(
      code,
      name,
      body.contact_email !== undefined ? body.contact_email.trim().toLowerCase() : existing.contact_email,
      body.contact_phone !== undefined ? body.contact_phone.trim() : existing.contact_phone,
      body.address !== undefined ? body.address.trim() : existing.address,
      status,
      isActive,
      nowIso,
      id
    )
    .run();

  const updated = await c.env.DB.prepare('SELECT * FROM caterings WHERE id = ?').bind(id).first<CateringRow>();
  return c.json({
    success: true,
    data: updated ? { ...updated, is_active: updated.is_active === 1 } : null,
    message: 'Catering updated.',
  });
});

superAdminRouter.patch('/caterings/:id/status', async (c) => {
  const admin = c.get('user');
  const id = Number(c.req.param('id'));
  const existing = await c.env.DB.prepare('SELECT * FROM caterings WHERE id = ?').bind(id).first<CateringRow>();
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Catering not found.');

  const body = await c.req.json<{ status?: string }>().catch(() => ({} as { status?: string }));
  const nextStatus = body.status
    ? body.status.toUpperCase()
    : existing.status === 'ACTIVE'
    ? 'SUSPENDED'
    : 'ACTIVE';
  const nextActive = nextStatus === 'ACTIVE' ? 1 : 0;
  const nowIso = nowUtcIso();

  await c.env.DB.prepare('UPDATE caterings SET status = ?, is_active = ?, updated_at = ? WHERE id = ?')
    .bind(nextStatus, nextActive, nowIso, id)
    .run();
  await c.env.DB.prepare(
    `INSERT INTO audit_logs (user_id, catering_id, action, entity_type, entity_id, metadata_json, created_at)
     VALUES (?, ?, 'CATERING_STATUS_CHANGED', 'Catering', ?, ?, ?)`
  )
    .bind(admin.id, id, String(id), JSON.stringify({ status: nextStatus }), nowIso)
    .run();

  return c.json({
    success: true,
    data: { id, status: nextStatus, is_active: nextActive === 1 },
    message: `Catering ${nextStatus === 'ACTIVE' ? 'activated' : 'suspended'}.`,
  });
});

superAdminRouter.get('/catering-admins', async (c) => {
  const rows = await c.env.DB.prepare(
    `SELECT ca.id, ca.catering_id, ca.user_id, ca.name, ca.is_active, ca.created_at,
            u.username, u.email, c.name AS catering_name, c.code AS catering_code
     FROM catering_admins ca
     JOIN users u ON u.id = ca.user_id
     JOIN caterings c ON c.id = ca.catering_id
     ORDER BY ca.id DESC`
  ).all<{
    id: number;
    catering_id: number;
    user_id: number;
    name: string;
    is_active: number;
    created_at: string;
    username: string;
    email: string;
    catering_name: string;
    catering_code: string;
  }>();

  return c.json({
    success: true,
    data: rows.results.map((r) => ({ ...r, is_active: r.is_active === 1 })),
    message: 'Catering admins loaded.',
  });
});

superAdminRouter.post('/catering-admins', async (c) => {
  const superAdmin = c.get('user');
  const body = await c.req.json<{
    catering_id?: number;
    username?: string;
    email?: string;
    name?: string;
    password?: string;
  }>();
  const cateringId = Number(body.catering_id);
  const username = (body.username || '').trim();
  const email = (body.email || '').trim().toLowerCase();
  const name = (body.name || '').trim();
  const password = body.password || '';

  if (!Number.isFinite(cateringId)) throw new ApiError(422, 'VALIDATION_ERROR', 'Catering ID is required.');
  const cat = await c.env.DB.prepare('SELECT id, name FROM caterings WHERE id = ?')
    .bind(cateringId)
    .first<{ id: number; name: string }>();
  if (!cat) throw new ApiError(404, 'NOT_FOUND', 'Catering company not found.');
  if (username.length < 3 || !EMAIL_RE.test(email) || name.length < 2 || password.length < 6) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Valid username, email, name, and password (min 6 chars) required.');
  }

  const dup = await c.env.DB.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(email) = ?')
    .bind(username, email)
    .first();
  if (dup) throw new ApiError(409, 'DUPLICATE_ACCOUNT', 'Username or email already exists.');

  const pwHash = await hashPassword(password);
  const nowIso = nowUtcIso();
  const uRes = await c.env.DB.prepare(
    `INSERT INTO users (username, email, password_hash, role, catering_id, account_status, first_login_completed, is_active, created_at, updated_at)
     VALUES (?, ?, ?, 'ADMIN', ?, 'ACTIVE', 1, 1, ?, ?)`
  )
    .bind(username, email, pwHash, cateringId, nowIso, nowIso)
    .run();
  const userId = Number(uRes.meta.last_row_id);
  const aRes = await c.env.DB.prepare(
    `INSERT INTO catering_admins (catering_id, user_id, name, is_active, created_at, updated_at)
     VALUES (?, ?, ?, 1, ?, ?)`
  )
    .bind(cateringId, userId, name, nowIso, nowIso)
    .run();

  await c.env.DB.prepare(
    `INSERT INTO audit_logs (user_id, catering_id, action, entity_type, entity_id, metadata_json, created_at)
     VALUES (?, ?, 'CATERING_ADMIN_CREATED', 'CateringAdmin', ?, ?, ?)`
  )
    .bind(superAdmin.id, cateringId, String(aRes.meta.last_row_id), JSON.stringify({ username, email }), nowIso)
    .run();

  return c.json({
    success: true,
    data: {
      id: Number(aRes.meta.last_row_id),
      catering_id: cateringId,
      catering_name: cat.name,
      user_id: userId,
      username,
      email,
      name,
      is_active: true,
    },
    message: `Assigned Catering Admin '${username}' to ${cat.name}.`,
  });
});

superAdminRouter.put('/catering-admins/:id', async (c) => {
  const superAdmin = c.get('user');
  const id = Number(c.req.param('id'));
  const existing = await c.env.DB.prepare(
    `SELECT ca.id, ca.catering_id, ca.user_id, ca.name, ca.is_active, u.username, u.email
     FROM catering_admins ca
     JOIN users u ON u.id = ca.user_id
     WHERE ca.id = ?`
  )
    .bind(id)
    .first<{
      id: number;
      catering_id: number;
      user_id: number;
      name: string;
      is_active: number;
      username: string;
      email: string;
    }>();
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Catering Admin not found.');

  const body = await c.req.json<{
    catering_id?: number;
    username?: string;
    email?: string;
    name?: string;
    password?: string;
  }>();
  const cateringId = body.catering_id !== undefined ? Number(body.catering_id) : existing.catering_id;
  const username = (body.username ?? existing.username).trim();
  const email = (body.email ?? existing.email).trim().toLowerCase();
  const name = (body.name ?? existing.name).trim();
  const newPassword = (body.password || '').trim();

  if (!Number.isFinite(cateringId)) throw new ApiError(422, 'VALIDATION_ERROR', 'Valid Catering ID is required.');
  const cat = await c.env.DB.prepare('SELECT id, name, code FROM caterings WHERE id = ?')
    .bind(cateringId)
    .first<{ id: number; name: string; code: string }>();
  if (!cat) throw new ApiError(404, 'NOT_FOUND', 'Catering company not found.');

  if (username.length < 3 || !EMAIL_RE.test(email) || name.length < 2) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Valid username (min 3 chars), email, and name (min 2 chars) are required.');
  }
  if (newPassword && newPassword.length < 6) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Password must be at least 6 characters.');
  }

  const dup = await c.env.DB.prepare(
    'SELECT id FROM users WHERE (LOWER(username) = LOWER(?) OR LOWER(email) = ?) AND id != ?'
  )
    .bind(username, email, existing.user_id)
    .first();
  if (dup) throw new ApiError(409, 'DUPLICATE_ACCOUNT', 'Another user already uses this username or email.');

  const nowIso = nowUtcIso();
  const userStmt = newPassword
    ? c.env.DB.prepare(
        'UPDATE users SET catering_id = ?, username = ?, email = ?, password_hash = ?, updated_at = ? WHERE id = ?'
      ).bind(cateringId, username, email, await hashPassword(newPassword), nowIso, existing.user_id)
    : c.env.DB.prepare(
        'UPDATE users SET catering_id = ?, username = ?, email = ?, updated_at = ? WHERE id = ?'
      ).bind(cateringId, username, email, nowIso, existing.user_id);

  await c.env.DB.batch([
    c.env.DB.prepare(
      'UPDATE catering_admins SET catering_id = ?, name = ?, updated_at = ? WHERE id = ?'
    ).bind(cateringId, name, nowIso, id),
    userStmt,
  ]);

  await c.env.DB.prepare(
    `INSERT INTO audit_logs (user_id, catering_id, action, entity_type, entity_id, metadata_json, created_at)
     VALUES (?, ?, 'CATERING_ADMIN_UPDATED', 'CateringAdmin', ?, ?, ?)`
  )
    .bind(superAdmin.id, cateringId, String(id), JSON.stringify({ username, email, name }), nowIso)
    .run();

  return c.json({
    success: true,
    data: {
      id,
      catering_id: cateringId,
      catering_name: cat.name,
      catering_code: cat.code,
      user_id: existing.user_id,
      username,
      email,
      name,
      is_active: existing.is_active === 1,
    },
    message: `Updated Catering Admin '${username}'.`,
  });
});

superAdminRouter.patch('/catering-admins/:id/status', async (c) => {
  const id = Number(c.req.param('id'));
  const row = await c.env.DB.prepare('SELECT * FROM catering_admins WHERE id = ?')
    .bind(id)
    .first<{ id: number; user_id: number; is_active: number }>();
  if (!row) throw new ApiError(404, 'NOT_FOUND', 'Catering Admin not found.');

  const nextActive = row.is_active === 1 ? 0 : 1;
  const nextStatus = nextActive === 1 ? 'ACTIVE' : 'INACTIVE';
  const nowIso = nowUtcIso();
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE catering_admins SET is_active = ?, updated_at = ? WHERE id = ?').bind(nextActive, nowIso, id),
    c.env.DB.prepare('UPDATE users SET is_active = ?, account_status = ?, updated_at = ? WHERE id = ?').bind(
      nextActive,
      nextStatus,
      nowIso,
      row.user_id
    ),
  ]);
  return c.json({
    success: true,
    data: { id, is_active: nextActive === 1 },
    message: `Catering Admin ${nextActive === 1 ? 'activated' : 'deactivated'}.`,
  });
});

superAdminRouter.get('/settings', async (c) => {
  const rows = await c.env.DB.prepare('SELECT setting_key, setting_value, updated_at FROM platform_settings ORDER BY id ASC').all<{
    setting_key: string;
    setting_value: string;
    updated_at: string;
  }>();
  return c.json({
    success: true,
    data: rows.results,
    message: 'Platform settings loaded.',
  });
});

superAdminRouter.put('/settings', async (c) => {
  const body = await c.req.json<{ settings?: Record<string, string> }>();
  const entries = Object.entries(body.settings || {});
  const nowIso = nowUtcIso();
  for (const [k, v] of entries) {
    const cleanKey = k.trim();
    if (!cleanKey) continue;
    await c.env.DB.prepare(
      `INSERT INTO platform_settings (setting_key, setting_value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = excluded.updated_at`
    )
      .bind(cleanKey, String(v ?? ''), nowIso)
      .run();
  }
  return c.json({ success: true, data: { updated: entries.length }, message: 'Platform settings updated.' });
});

superAdminRouter.get('/audit-logs', async (c) => {
  const cateringId = c.req.query('catering_id');
  const rows =
    cateringId === 'platform' || cateringId === '0'
      ? await c.env.DB.prepare(
          `SELECT a.*, u.username, c.name AS catering_name
           FROM audit_logs a
           LEFT JOIN users u ON u.id = a.user_id
           LEFT JOIN caterings c ON c.id = a.catering_id
           WHERE a.catering_id IS NULL
           ORDER BY a.created_at DESC LIMIT 200`
        ).all()
      : cateringId
      ? await c.env.DB.prepare(
          `SELECT a.*, u.username, c.name AS catering_name
           FROM audit_logs a
           LEFT JOIN users u ON u.id = a.user_id
           LEFT JOIN caterings c ON c.id = a.catering_id
           WHERE a.catering_id = ?
           ORDER BY a.created_at DESC LIMIT 200`
        )
          .bind(Number(cateringId))
          .all()
      : await c.env.DB.prepare(
          `SELECT a.*, u.username, c.name AS catering_name
           FROM audit_logs a
           LEFT JOIN users u ON u.id = a.user_id
           LEFT JOIN caterings c ON c.id = a.catering_id
           ORDER BY a.created_at DESC LIMIT 200`
        ).all();

  return c.json({
    success: true,
    data: rows.results,
    message: 'Platform audit logs loaded.',
  });
});

export default superAdminRouter;
