import { Hono } from 'hono';
import { getCurrentServer } from '../middleware/auth';
import { MEAL_LABELS, approveQr, ensureSessionsForDate, verifyQr } from '../services/meal';
import { ApiError, type AppVariables, type Env, type UserRow } from '../types';
import { hashPassword, verifyPassword } from '../utils/security';
import { formatTime12h, formatTime24h, getKolkataDateAndTime, nowUtcIso } from '../utils/time';

const serverRouter = new Hono<{ Bindings: Env; Variables: AppVariables }>();

serverRouter.get('/dashboard', async (c) => {
  const server = await getCurrentServer(c);
  const cateringId = server.catering_id || 1;
  const { dateStr, timeStr, istIso } = getKolkataDateAndTime();
  const sessions = await ensureSessionsForDate(c.env.DB, dateStr, cateringId);

  const currentSession =
    sessions.find((s) => s.is_enabled === 1 && timeStr >= s.start_time && timeStr <= s.end_time) || null;
  const nextSession = sessions.find((s) => s.is_enabled === 1 && s.start_time > timeStr) || null;

  const eligibleRow = await c.env.DB.prepare(
    `SELECT
       COUNT(*) AS total,
       SUM(CASE WHEN food_category = 'VEG' THEN 1 ELSE 0 END) AS veg,
       SUM(CASE WHEN food_category = 'NON_VEG' THEN 1 ELSE 0 END) AS non_veg
     FROM students WHERE catering_id = ? AND is_active = 1`
  )
    .bind(cateringId)
    .first<{ total: number; veg: number | null; non_veg: number | null }>();

  const eligibleTotal = eligibleRow?.total ?? 0;
  const eligibleVeg = eligibleRow?.veg ?? 0;
  const eligibleNonVeg = eligibleRow?.non_veg ?? 0;

  let distributedCount = 0;
  let vegCount = 0;
  let nonVegCount = 0;
  let remainingCount = 0;

  if (currentSession) {
    const counts = await c.env.DB.prepare(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN food_category = 'VEG' THEN 1 ELSE 0 END) AS veg,
         SUM(CASE WHEN food_category = 'NON_VEG' THEN 1 ELSE 0 END) AS non_veg
       FROM meal_collections WHERE meal_session_id = ?`
    )
      .bind(currentSession.id)
      .first<{ total: number; veg: number | null; non_veg: number | null }>();
    distributedCount = counts?.total ?? 0;
    vegCount = counts?.veg ?? 0;
    nonVegCount = counts?.non_veg ?? 0;
    remainingCount = Math.max(0, eligibleTotal - distributedCount);
  }

  const sessionIds = sessions.map((s) => s.id);
  const placeholders = sessionIds.map(() => '?').join(',');
  const allCols = sessionIds.length
    ? (
        await c.env.DB.prepare(
          `SELECT mc.id AS collection_id, mc.meal_session_id, mc.food_category, mc.meal_type, mc.collected_at,
                  st.student_id, st.name AS student_name, st.department, st.hostel_name,
                  fs.name AS server_name
           FROM meal_collections mc
           JOIN students st ON st.id = mc.student_id
           LEFT JOIN food_servers fs ON fs.id = mc.server_id
           WHERE mc.meal_session_id IN (${placeholders})
           ORDER BY mc.collected_at DESC`
        )
          .bind(...sessionIds)
          .all<{
            collection_id: number;
            meal_session_id: number;
            food_category: string;
            meal_type: string;
            collected_at: string;
            student_id: string;
            student_name: string;
            department: string;
            hostel_name: string;
            server_name: string | null;
          }>()
      ).results
    : [];

  const breakdown = sessions.map((s) => {
    const sCols = allCols.filter((col) => col.meal_session_id === s.id);
    return {
      meal_type: s.meal_type,
      meal_label: MEAL_LABELS[s.meal_type] || s.meal_type,
      timing_display: `${formatTime12h(s.start_time)} – ${formatTime12h(s.end_time)}`,
      is_active_now: Boolean(currentSession && currentSession.id === s.id),
      distributed: sCols.length,
      veg_count: sCols.filter((col) => col.food_category === 'VEG').length,
      non_veg_count: sCols.filter((col) => col.food_category === 'NON_VEG').length,
    };
  });

  const recentCollections = allCols.slice(0, 20).map((col) => ({
    collection_id: col.collection_id,
    student_id: col.student_id,
    student_name: col.student_name,
    department: col.department,
    hostel_name: col.hostel_name,
    food_category: col.food_category,
    meal_type: col.meal_type,
    meal_label: MEAL_LABELS[col.meal_type] || col.meal_type,
    collected_at: col.collected_at,
    server_name: col.server_name || server.name,
  }));

  let studentStatuses: Array<Record<string, unknown>> = [];
  if (currentSession) {
    const activeStudents = await c.env.DB.prepare(
      'SELECT id, student_id, name, department, hostel_name, food_category FROM students WHERE catering_id = ? AND is_active = 1 ORDER BY student_id ASC'
    )
      .bind(cateringId)
      .all<{
      id: number;
      student_id: string;
      name: string;
      department: string;
      hostel_name: string;
      food_category: string;
    }>();

    for (const st of activeStudents.results) {
      await c.env.DB.prepare(
        `INSERT OR IGNORE INTO meal_transactions (student_id, meal_id, meal_type, meal_date, collection_status)
         VALUES (?, ?, ?, ?, 'Not Received')`
      )
        .bind(st.id, currentSession.id, currentSession.meal_type, currentSession.session_date)
        .run();
    }

    const txRows = await c.env.DB.prepare(
      `SELECT st.student_id, st.name AS student_name, st.department, st.hostel_name, st.food_category,
              mt.meal_type, mt.collection_status, mt.collected_at
       FROM meal_transactions mt
       JOIN students st ON st.id = mt.student_id
       WHERE mt.meal_id = ? AND mt.meal_date = ?
       ORDER BY st.student_id ASC`
    )
      .bind(currentSession.id, currentSession.session_date)
      .all<{
        student_id: string;
        student_name: string;
        department: string;
        hostel_name: string;
        food_category: string;
        meal_type: string;
        collection_status: string;
        collected_at: string | null;
      }>();

    studentStatuses = txRows.results.map((tx) => ({
      student_id: tx.student_id,
      student_name: tx.student_name,
      department: tx.department,
      hostel_name: tx.hostel_name,
      food_category: tx.food_category,
      meal_type: tx.meal_type,
      meal_label: MEAL_LABELS[tx.meal_type] || tx.meal_type,
      collection_status: tx.collection_status,
      collected_at: tx.collected_at,
    }));
  }

  return c.json({
    success: true,
    data: {
      server_time_ist: istIso,
      date: dateStr,
      current_session: currentSession
        ? {
            session_id: currentSession.id,
            meal_type: currentSession.meal_type,
            meal_label: MEAL_LABELS[currentSession.meal_type] || currentSession.meal_type,
            start_time: formatTime24h(currentSession.start_time),
            end_time: formatTime24h(currentSession.end_time),
            timing_display: `${formatTime12h(currentSession.start_time)} – ${formatTime12h(currentSession.end_time)}`,
            veg_menu: currentSession.veg_menu,
            non_veg_menu: currentSession.non_veg_menu,
          }
        : null,
      next_session: nextSession
        ? {
            meal_type: nextSession.meal_type,
            meal_label: MEAL_LABELS[nextSession.meal_type] || nextSession.meal_type,
            timing_display: `${formatTime12h(nextSession.start_time)} – ${formatTime12h(nextSession.end_time)}`,
          }
        : null,
      total_eligible_students: eligibleTotal,
      eligible_veg_students: eligibleVeg,
      eligible_non_veg_students: eligibleNonVeg,
      total_meals_distributed: distributedCount,
      remaining_meals: remainingCount,
      veg_meal_count: vegCount,
      non_veg_meal_count: nonVegCount,
      today_breakdown: breakdown,
      recent_collections: recentCollections,
      student_statuses: studentStatuses,
    },
    message: 'Server dashboard data retrieved.',
  });
});

serverRouter.post('/scan/verify', async (c) => {
  const server = await getCurrentServer(c);
  const body = await c.req.json<{ token?: string }>();
  if (!body.token?.trim()) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'QR token is required.');
  }
  const ip = c.req.header('CF-Connecting-IP') || c.req.header('X-Forwarded-For') || null;
  const data = await verifyQr(c.env.DB, body.token, server, server.user_id, ip);
  return c.json({ success: true, data, message: 'QR Code verified. Review student category and approve.' });
});

serverRouter.post('/scan/approve', async (c) => {
  const server = await getCurrentServer(c);
  const body = await c.req.json<{ token_id?: number }>();
  if (!body.token_id) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'token_id is required.');
  }
  const ip = c.req.header('CF-Connecting-IP') || c.req.header('X-Forwarded-For') || null;
  const data = await approveQr(c.env.DB, Number(body.token_id), server, server.user_id, ip);
  return c.json({ success: true, data, message: String(data.message || 'Meal Approved') });
});

serverRouter.get('/recent-collections', async (c) => {
  const server = await getCurrentServer(c);
  const { dateStr } = getKolkataDateAndTime();
  const sessions = await ensureSessionsForDate(c.env.DB, dateStr, server.catering_id || 1);
  const sessionIds = sessions.map((s) => s.id);
  const placeholders = sessionIds.map(() => '?').join(',');

  const rows = sessionIds.length
    ? (
        await c.env.DB.prepare(
          `SELECT mc.id AS collection_id, mc.food_category, mc.meal_type, mc.collected_at,
                  st.student_id, st.name AS student_name, st.department, st.hostel_name,
                  fs.name AS server_name
           FROM meal_collections mc
           JOIN students st ON st.id = mc.student_id
           LEFT JOIN food_servers fs ON fs.id = mc.server_id
           WHERE mc.meal_session_id IN (${placeholders})
           ORDER BY mc.collected_at DESC
           LIMIT 30`
        )
          .bind(...sessionIds)
          .all<{
            collection_id: number;
            food_category: string;
            meal_type: string;
            collected_at: string;
            student_id: string;
            student_name: string;
            department: string;
            hostel_name: string;
            server_name: string | null;
          }>()
      ).results
    : [];

  const items = rows.map((r) => ({
    collection_id: r.collection_id,
    student_id: r.student_id,
    student_name: r.student_name,
    department: r.department,
    hostel_name: r.hostel_name,
    food_category: r.food_category,
    meal_type: r.meal_type,
    meal_label: MEAL_LABELS[r.meal_type] || r.meal_type,
    collected_at: r.collected_at,
    server_name: r.server_name || server.name,
  }));
  return c.json({ success: true, data: items, message: 'Recent collections retrieved.' });
});

serverRouter.get('/profile', async (c) => {
  const server = await getCurrentServer(c);
  return c.json({
    success: true,
    data: {
      server_code: server.server_code,
      name: server.name,
      email: server.email,
      counter_name: server.counter_name,
      is_active: server.is_active === 1,
    },
    message: 'Server profile retrieved.',
  });
});

serverRouter.post('/change-password', async (c) => {
  const server = await getCurrentServer(c);
  const body = await c.req.json<{ current_password?: string; new_password?: string }>();
  if (!body.current_password || !body.new_password || body.new_password.length < 6 || body.new_password.length > 128) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Current password and new password (6–128 chars) are required.');
  }
  const user = await c.env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(server.user_id).first<UserRow>();
  if (!user) throw new ApiError(404, 'USER_NOT_FOUND', 'Server user not found.');
  const check = await verifyPassword(body.current_password, user.password_hash);
  if (!check.valid) {
    throw new ApiError(401, 'INVALID_CURRENT_PASSWORD', 'Current password is incorrect.');
  }
  const newHash = await hashPassword(body.new_password);
  const nowIso = nowUtcIso();
  await c.env.DB.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
    .bind(newHash, nowIso, user.id)
    .run();
  return c.json({
    success: true,
    data: { username: user.username, changed: true },
    message: 'Password updated successfully.',
  });
});

export default serverRouter;
