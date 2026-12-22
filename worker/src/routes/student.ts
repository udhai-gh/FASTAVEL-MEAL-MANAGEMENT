import { Hono } from 'hono';
import { requireAuth } from '../middleware/auth';
import {
  MEAL_LABELS,
  generateMealQr,
  getStudentMealsDashboard,
  getStudentWeeklyMenu,
  qrToSvgDataUrl,
} from '../services/meal';
import { formatTime12h, getKolkataDateAndTime, nowUtcIso } from '../utils/time';
import { ApiError, type AppVariables, type Env, type StudentRow } from '../types';

const studentRouter = new Hono<{ Bindings: Env; Variables: AppVariables }>();

studentRouter.use('*', requireAuth('STUDENT'));

const MAX_PROFILE_PHOTO_BYTES = 512 * 1024;

function detectImageMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function serializeStudentProfile(student: StudentRow) {
  return {
    id: student.id,
    student_id: student.student_id,
    email: student.email,
    name: student.name,
    department: student.department,
    hostel_name: student.hostel_name,
    food_category: student.food_category,
    profile_photo_url: student.profile_photo_url ?? null,
    first_login_completed: student.first_login_completed === 1,
    account_status: student.account_status,
    is_active: student.is_active === 1,
  };
}

async function loadActiveStudent(db: D1Database, userId: number): Promise<StudentRow> {
  const student = await db.prepare('SELECT * FROM students WHERE user_id = ?').bind(userId).first<StudentRow>();
  if (!student || student.is_active !== 1 || student.account_status !== 'ACTIVE') {
    throw new ApiError(403, 'STUDENT_INACTIVE', 'Student profile not found or inactive.');
  }
  return student;
}

studentRouter.get('/profile', async (c) => {
  const user = c.get('user');
  const student = await loadActiveStudent(c.env.DB, user.id);
  return c.json({
    success: true,
    data: serializeStudentProfile(student),
    message: 'Student profile retrieved.',
  });
});

studentRouter.put('/profile', async (c) => {
  const user = c.get('user');
  const student = await loadActiveStudent(c.env.DB, user.id);
  const body = await c.req.json<{ name?: string; department?: string; hostel_name?: string }>();

  const nextName = body.name !== undefined ? body.name.trim() : student.name;
  const nextDept = body.department !== undefined ? body.department.trim() : student.department;
  const nextHostel = body.hostel_name !== undefined ? body.hostel_name.trim() : student.hostel_name;

  if (nextName.length < 2 || nextDept.length < 1 || nextHostel.length < 1) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Name (min 2 chars), department, and hostel name are required.');
  }

  const nowIso = nowUtcIso();
  await c.env.DB.prepare('UPDATE students SET name = ?, department = ?, hostel_name = ?, updated_at = ? WHERE id = ?')
    .bind(nextName, nextDept, nextHostel, nowIso, student.id)
    .run();

  const updated = await loadActiveStudent(c.env.DB, user.id);
  await c.env.DB.prepare(
    `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, metadata_json, created_at)
     VALUES (?, 'STUDENT_PROFILE_UPDATED', 'Student', ?, ?, ?)`
  )
    .bind(user.id, String(student.id), JSON.stringify({ student_id: student.student_id }), nowIso)
    .run();

  return c.json({
    success: true,
    data: serializeStudentProfile(updated),
    message: 'Student profile updated.',
  });
});

studentRouter.post('/profile/photo', async (c) => {
  const user = c.get('user');
  const student = await loadActiveStudent(c.env.DB, user.id);
  const form = await c.req.formData();
  const rawFile = form.get('file') as unknown as { arrayBuffer?: () => Promise<ArrayBuffer>; size?: number } | null;
  if (!rawFile || typeof rawFile === 'string' || typeof rawFile.arrayBuffer !== 'function') {
    throw new ApiError(422, 'EMPTY_FILE', 'Please select an image file.');
  }

  const buf = await rawFile.arrayBuffer();
  const bytes = new Uint8Array(buf);
  if (bytes.length === 0) {
    throw new ApiError(422, 'EMPTY_FILE', 'Please select an image file.');
  }
  if (bytes.length > MAX_PROFILE_PHOTO_BYTES) {
    throw new ApiError(413, 'FILE_TOO_LARGE', 'Profile photo must be 512 KB or smaller.');
  }
  const mime = detectImageMime(bytes);
  if (!mime) {
    throw new ApiError(422, 'INVALID_IMAGE_TYPE', 'Only JPEG, PNG, and WebP images are allowed.');
  }

  const dataUrl = `data:${mime};base64,${bytesToBase64(bytes)}`;
  const nowIso = nowUtcIso();
  await c.env.DB.prepare('UPDATE students SET profile_photo_url = ?, updated_at = ? WHERE id = ?')
    .bind(dataUrl, nowIso, student.id)
    .run();

  const updated = await loadActiveStudent(c.env.DB, user.id);
  await c.env.DB.prepare(
    `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, metadata_json, created_at)
     VALUES (?, 'STUDENT_PHOTO_UPDATED', 'Student', ?, ?, ?)`
  )
    .bind(user.id, String(student.id), JSON.stringify({ student_id: student.student_id, mime, bytes: bytes.length }), nowIso)
    .run();

  return c.json({
    success: true,
    data: serializeStudentProfile(updated),
    message: 'Profile photo updated.',
  });
});

studentRouter.delete('/profile/photo', async (c) => {
  const user = c.get('user');
  const student = await loadActiveStudent(c.env.DB, user.id);
  const nowIso = nowUtcIso();
  await c.env.DB.prepare('UPDATE students SET profile_photo_url = NULL, updated_at = ? WHERE id = ?')
    .bind(nowIso, student.id)
    .run();

  const updated = await loadActiveStudent(c.env.DB, user.id);
  return c.json({
    success: true,
    data: serializeStudentProfile(updated),
    message: 'Profile photo removed.',
  });
});

studentRouter.get('/meals/today', async (c) => {
  const user = c.get('user');
  const student = await loadActiveStudent(c.env.DB, user.id);
  const data = await getStudentMealsDashboard(c.env.DB, student);
  return c.json({ success: true, data, message: "Today's meal status retrieved." });
});

studentRouter.get('/weekly-menu', async (c) => {
  const user = c.get('user');
  const student = await loadActiveStudent(c.env.DB, user.id);
  const data = await getStudentWeeklyMenu(c.env.DB, student);
  return c.json({ success: true, data, message: 'Weekly meal menu retrieved.' });
});

studentRouter.post('/meals/:mealType/qr', async (c) => {
  const user = c.get('user');
  const student = await loadActiveStudent(c.env.DB, user.id);
  const mealType = c.req.param('mealType');
  const ip = c.req.header('CF-Connecting-IP') || c.req.header('X-Forwarded-For') || null;
  const data = await generateMealQr(c.env.DB, student, mealType, user.id, ip);
  return c.json({ success: true, data, message: `${data.meal_label} QR Code generated.` });
});

studentRouter.get('/meals/history', async (c) => {
  const user = c.get('user');
  const student = await loadActiveStudent(c.env.DB, user.id);
  const rows = await c.env.DB.prepare(
    `SELECT mc.id AS collection_id, mc.meal_type, mc.food_category, mc.collected_at,
            ms.session_date, fs.name AS server_name
     FROM meal_collections mc
     LEFT JOIN meal_sessions ms ON ms.id = mc.meal_session_id
     LEFT JOIN food_servers fs ON fs.id = mc.server_id
     WHERE mc.student_id = ?
     ORDER BY mc.collected_at DESC
     LIMIT 60`
  )
    .bind(student.id)
    .all<{
      collection_id: number;
      meal_type: string;
      food_category: string;
      collected_at: string;
      session_date: string | null;
      server_name: string | null;
    }>();

  const history = rows.results.map((r) => ({
    collection_id: r.collection_id,
    meal_type: r.meal_type,
    meal_label: MEAL_LABELS[r.meal_type] || r.meal_type,
    food_category: r.food_category,
    session_date: r.session_date,
    collected_at: r.collected_at,
    server_name: r.server_name || 'Mess Counter',
  }));
  return c.json({ success: true, data: history, message: 'Meal collection history retrieved.' });
});

studentRouter.get('/meal-menus', async (c) => {
  const user = c.get('user');
  const student = await loadActiveStudent(c.env.DB, user.id);
  const rows = await c.env.DB.prepare(
    'SELECT id, meal_date, meal_type, veg_dish, non_veg_dish, description FROM date_meal_menus WHERE catering_id = ? ORDER BY meal_date ASC, meal_type ASC'
  )
    .bind(student.catering_id)
    .all<{
    id: number;
    meal_date: string;
    meal_type: string;
    veg_dish: string;
    non_veg_dish: string;
    description: string;
  }>();

  const isNonVeg = student.food_category === 'NON_VEG';
  const menus = rows.results.map((r) => {
    const dish = (isNonVeg ? r.non_veg_dish : r.veg_dish).trim();
    return {
      id: r.id,
      meal_date: r.meal_date,
      meal_type: r.meal_type,
      meal_label: MEAL_LABELS[r.meal_type] || r.meal_type,
      dish: dish || 'Not scheduled',
      description: r.description,
    };
  });

  return c.json({
    success: true,
    data: { food_category: student.food_category, menus },
    message: 'Saved meal menus retrieved.',
  });
});

studentRouter.get('/tokens', async (c) => {
  const user = c.get('user');
  const student = await loadActiveStudent(c.env.DB, user.id);
  const rows = await c.env.DB.prepare(
    `SELECT mt.id AS token_id, mt.status, mt.raw_token, mt.special_dish_name, mt.expires_at, mt.generated_at, mt.used_at,
            ms.session_date AS meal_date, ms.meal_type, ms.start_time, ms.end_time
     FROM meal_tokens mt
     JOIN meal_sessions ms ON ms.id = mt.meal_session_id
     WHERE mt.student_id = ? AND mt.status IN ('ACTIVE', 'USED')
     ORDER BY ms.session_date ASC, ms.meal_type ASC`
  )
    .bind(student.id)
    .all<{
      token_id: number;
      status: string;
      raw_token: string | null;
      special_dish_name: string | null;
      expires_at: string;
      generated_at: string;
      used_at: string | null;
      meal_date: string;
      meal_type: string;
      start_time: string;
      end_time: string;
    }>();

  const { dateStr, timeStr } = getKolkataDateAndTime();
  const nowIso = nowUtcIso();
  const validRows = [];
  for (const r of rows.results) {
    const isExpired =
      r.status === 'ACTIVE' &&
      (r.meal_date < dateStr || (r.meal_date === dateStr && timeStr > r.end_time) || r.expires_at < nowIso);
    if (isExpired) {
      await c.env.DB.prepare("UPDATE meal_tokens SET status = 'EXPIRED' WHERE id = ?").bind(r.token_id).run();
      continue;
    }
    validRows.push(r);
  }

  const tokens = await Promise.all(
    validRows.map(async (r) => ({
      token_id: r.token_id,
      meal_date: r.meal_date,
      meal_type: r.meal_type,
      meal_label: MEAL_LABELS[r.meal_type] || r.meal_type,
      timing_display: `${formatTime12h(r.start_time)} – ${formatTime12h(r.end_time)}`,
      food_category: student.food_category,
      special_dish_name: r.special_dish_name,
      status: r.status,
      raw_token: r.raw_token,
      qr_image: r.raw_token ? await qrToSvgDataUrl(r.raw_token) : null,
      expires_at: r.expires_at,
      generated_at: r.generated_at,
      used_at: r.used_at,
    }))
  );

  return c.json({ success: true, data: tokens, message: 'Student meal tokens retrieved.' });
});

const VALID_COMPLAINT_MEALS = new Set(['BREAKFAST', 'LUNCH', 'SNACKS', 'DINNER', 'GENERAL']);

studentRouter.get('/complaints', async (c) => {
  const user = c.get('user');
  const student = await loadActiveStudent(c.env.DB, user.id);
  const rows = await c.env.DB.prepare(
    `SELECT id, meal_type, meal_date, subject, description, photo_url, status, admin_reply, resolved_at, created_at, updated_at
     FROM food_complaints
     WHERE student_id = ? AND catering_id = ?
     ORDER BY created_at DESC
     LIMIT 100`
  )
    .bind(student.id, student.catering_id || 1)
    .all<{
      id: number;
      meal_type: string;
      meal_date: string;
      subject: string;
      description: string;
      photo_url: string | null;
      status: string;
      admin_reply: string;
      resolved_at: string | null;
      created_at: string;
      updated_at: string;
    }>();

  return c.json({
    success: true,
    data: rows.results,
    message: 'Student food complaints retrieved.',
  });
});

studentRouter.post('/complaints', async (c) => {
  const user = c.get('user');
  const student = await loadActiveStudent(c.env.DB, user.id);
  const contentType = (c.req.header('content-type') || '').toLowerCase();

  let rawMealType = 'GENERAL';
  let rawMealDate = '';
  let rawSubject = '';
  let rawDescription = '';
  let photoUrl: string | null = null;

  if (contentType.includes('multipart/form-data')) {
    const form = await c.req.formData();
    rawMealType = String(form.get('meal_type') ?? 'GENERAL');
    rawMealDate = String(form.get('meal_date') ?? '');
    rawSubject = String(form.get('subject') ?? '');
    rawDescription = String(form.get('description') ?? '');
    const rawPhoto = form.get('photo') as unknown as {
      name?: string;
      arrayBuffer?: () => Promise<ArrayBuffer>;
    } | null;
    if (rawPhoto && typeof rawPhoto !== 'string' && typeof rawPhoto.arrayBuffer === 'function') {
      const bytes = new Uint8Array(await rawPhoto.arrayBuffer());
      if (bytes.length > 0) {
        if (bytes.length > MAX_PROFILE_PHOTO_BYTES) {
          throw new ApiError(413, 'FILE_TOO_LARGE', 'Complaint photo must be at most 512 KB.');
        }
        const mime = detectImageMime(bytes);
        if (!mime) {
          throw new ApiError(422, 'INVALID_FILE_TYPE', 'Only JPG, JPEG, PNG, and WEBP images are allowed.');
        }
        photoUrl = `data:${mime};base64,${bytesToBase64(bytes)}`;
      }
    }
  } else {
    const body = await c.req.json<{
      meal_type?: string;
      meal_date?: string;
      subject?: string;
      description?: string;
    }>();
    rawMealType = body.meal_type || 'GENERAL';
    rawMealDate = body.meal_date || '';
    rawSubject = body.subject || '';
    rawDescription = body.description || '';
  }

  const { dateStr } = getKolkataDateAndTime();
  const mealType = rawMealType.trim().toUpperCase();
  if (!VALID_COMPLAINT_MEALS.has(mealType)) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Meal type must be Breakfast, Lunch, Snacks, Dinner, or General.');
  }
  const mealDate = (rawMealDate || dateStr).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(mealDate)) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Valid meal date (YYYY-MM-DD) is required.');
  }
  const subject = rawSubject.trim().replace(/\s+/g, ' ');
  const description = rawDescription.trim();
  if (subject.length < 3 || subject.length > 120) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Subject must be 3–120 characters.');
  }
  if (description.length < 5 || description.length > 1000) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Description must be 5–1000 characters.');
  }

  const cateringId = student.catering_id || 1;
  const nowIso = nowUtcIso();
  const res = await c.env.DB.prepare(
    `INSERT INTO food_complaints
     (catering_id, student_id, student_roll_no, student_name, meal_type, meal_date, subject, description, photo_url, status, admin_reply, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', '', ?, ?)`
  )
    .bind(
      cateringId,
      student.id,
      student.student_id,
      student.name,
      mealType,
      mealDate,
      subject,
      description,
      photoUrl,
      nowIso,
      nowIso
    )
    .run();

  return c.json(
    {
      success: true,
      data: {
        id: Number(res.meta.last_row_id),
        meal_type: mealType,
        meal_date: mealDate,
        subject,
        description,
        photo_url: photoUrl,
        status: 'OPEN',
        admin_reply: '',
        resolved_at: null,
        created_at: nowIso,
        updated_at: nowIso,
      },
      message: 'Your food complaint has been sent to the Catering Admin.',
    },
    201
  );
});

export default studentRouter;
