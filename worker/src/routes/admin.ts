import { Hono } from 'hono';
import { unzipSync } from 'fflate';
import * as XLSX from 'xlsx';
import { requireAuth } from '../middleware/auth';
import {
  MEAL_LABELS,
  MEAL_ORDER,
  type WeeklyMenuRow,
  ensureDefaultConfigs,
  ensureSessionsForDate,
  getAdminWeeklyTimetable,
  resolveCategorySpecialDishes,
  saveWeeklyTimetable,
} from '../services/meal';
import { ApiError, type AppVariables, type Env, type FoodServerRow, type StudentRow } from '../types';
import { hashPassword } from '../utils/security';
import { combineKolkataUtcIso, formatTime12h, formatTime24h, getKolkataDateAndTime, nowUtcIso } from '../utils/time';
import { sha256Hex } from '../services/meal';

const adminRouter = new Hono<{ Bindings: Env; Variables: AppVariables }>();
adminRouter.use('*', requireAuth('ADMIN'));

function requireAdminCateringId(c: { get: (k: 'user') => AppVariables['user'] }): number {
  const user = c.get('user');
  if (!user.catering_id) {
    throw new ApiError(403, 'NO_CATERING_ASSIGNED', 'Admin account is not assigned to any catering.');
  }
  return user.catering_id;
}

const ID_CODE_RE = /^[A-Za-z0-9_-]{2,40}$/;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function defaultStudentPassword(studentId: string): string {
  const clean = studentId.trim().toUpperCase();
  return clean.length >= 6 ? clean.slice(-6) : clean;
}

function defaultStudentEmail(studentId: string): string {
  return `${studentId.trim().toLowerCase()}@kce.ac.in`;
}

function parseHhmm(raw: string): string {
  const match = raw.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!match) throw new ApiError(422, 'VALIDATION_ERROR', 'Time must be in HH:MM format.');
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Invalid hour or minute.');
  }
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;
}

function toXlsxBytes(
  sheetName: string,
  headers: string[],
  rows: Array<Array<string | number>>,
  colWidths?: number[]
): ArrayBuffer {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  if (colWidths?.length) {
    ws['!cols'] = colWidths.map((wch) => ({ wch }));
  }
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
}

function toCsvResponse(headers: string[], rows: Array<Array<string | number | null | undefined>>, filename: string): Response {
  const esc = (v: string | number | null | undefined) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const body = [headers.join(','), ...rows.map((r) => r.map(esc).join(','))].join('\r\n');
  return new Response(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
}

function xlsxResponse(buf: ArrayBuffer, filename: string): Response {
  return new Response(buf, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
}

const MAX_IMPORT_PHOTO_BYTES = 512 * 1024;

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

function extractXlsxRowPhotos(buf: ArrayBuffer): Map<number, string> {
  const photos = new Map<number, string>();
  try {
    const zip = unzipSync(new Uint8Array(buf));
    const decoder = new TextDecoder();

    // Find drawing XML referenced by sheet1.xml.rels (fallback to xl/drawings/drawing1.xml)
    let drawingPath = 'xl/drawings/drawing1.xml';
    const sheetRelsBytes = zip['xl/worksheets/_rels/sheet1.xml.rels'];
    if (sheetRelsBytes) {
      const sheetRelsXml = decoder.decode(sheetRelsBytes);
      const drawMatch = sheetRelsXml.match(/Target="([^"]*drawings\/[^"]+\.xml)"/i);
      if (drawMatch?.[1]) {
        drawingPath = drawMatch[1].replace(/^\.\.\//, 'xl/').replace(/^\/+/, '');
      }
    }

    const drawingBytes = zip[drawingPath];
    if (!drawingBytes) return photos;

    const drawingFile = drawingPath.split('/').pop() || 'drawing1.xml';
    const drawingRelsPath = `xl/drawings/_rels/${drawingFile}.rels`;
    const drawingRelsBytes = zip[drawingRelsPath];
    if (!drawingRelsBytes) return photos;

    const relMap = new Map<string, string>();
    const relXml = decoder.decode(drawingRelsBytes);
    const relRegex = /<Relationship\b[^>]*>/gi;
    let relMatch: RegExpExecArray | null;
    while ((relMatch = relRegex.exec(relXml)) !== null) {
      const tag = relMatch[0];
      const idMatch = tag.match(/\bId="([^"]+)"/i);
      const targetMatch = tag.match(/\bTarget="([^"]+)"/i);
      if (idMatch?.[1] && targetMatch?.[1]) {
        const cleanTarget = targetMatch[1].replace(/^\.\.\//, 'xl/').replace(/^\/+/, '');
        relMap.set(idMatch[1], cleanTarget);
      }
    }

    const drawingXml = decoder.decode(drawingBytes);
    const anchorRegex = /<(?:xdr:)?(?:twoCellAnchor|oneCellAnchor)\b[\s\S]*?<\/(?:xdr:)?(?:twoCellAnchor|oneCellAnchor)>/gi;
    let anchorMatch: RegExpExecArray | null;
    while ((anchorMatch = anchorRegex.exec(drawingXml)) !== null) {
      const block = anchorMatch[0];
      const rowMatch = block.match(/<(?:xdr:)?from>[\s\S]*?<(?:xdr:)?row>(\d+)<\/(?:xdr:)?row>/i);
      const embedMatch = block.match(/\br:embed="([^"]+)"/i);
      if (!rowMatch?.[1] || !embedMatch?.[1]) continue;

      const rowNum = Number(rowMatch[1]) + 1;
      const mediaPath = relMap.get(embedMatch[1]);
      if (!mediaPath) continue;

      const mediaBytes = zip[mediaPath];
      if (!mediaBytes || mediaBytes.length === 0 || mediaBytes.length > MAX_IMPORT_PHOTO_BYTES) continue;

      const mime = detectImageMime(mediaBytes);
      if (!mime) continue;

      photos.set(rowNum, `data:${mime};base64,${bytesToBase64(mediaBytes)}`);
    }
  } catch {
    return new Map();
  }
  return photos;
}

function extractZipPhotos(buf: ArrayBuffer | null): {
  photos: Map<string, { dataUrl: string; filename: string }>;
  invalidFiles: string[];
} {
  const photos = new Map<string, { dataUrl: string; filename: string }>();
  const invalidFiles: string[] = [];
  if (!buf || buf.byteLength === 0) return { photos, invalidFiles };
  if (buf.byteLength > 25 * 1024 * 1024) {
    throw new ApiError(413, 'ZIP_TOO_LARGE', 'Photo ZIP file exceeds the 25 MB limit.');
  }
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(new Uint8Array(buf));
  } catch {
    throw new ApiError(400, 'INVALID_ZIP', 'Uploaded photo archive is not a valid ZIP file.');
  }
  for (const [entryPath, raw] of Object.entries(entries)) {
    const norm = entryPath.replace(/\\/g, '/');
    if (norm.endsWith('/') || norm.startsWith('__MACOSX/') || norm.includes('/__MACOSX/')) continue;
    const basename = (norm.split('/').pop() || '').trim();
    if (!basename || basename.startsWith('.')) continue;
    const dotIdx = basename.lastIndexOf('.');
    if (dotIdx <= 0) {
      invalidFiles.push(basename);
      continue;
    }
    const stem = basename.slice(0, dotIdx).trim().toUpperCase();
    const ext = basename.slice(dotIdx + 1).toLowerCase();
    if (!stem || !['jpg', 'jpeg', 'png'].includes(ext)) {
      invalidFiles.push(basename);
      continue;
    }
    if (!raw || raw.length === 0 || raw.length > MAX_IMPORT_PHOTO_BYTES) {
      invalidFiles.push(raw && raw.length > MAX_IMPORT_PHOTO_BYTES ? `${basename} (>512 KB)` : basename);
      continue;
    }
    const mime = detectImageMime(raw);
    const expectedMime = ext === 'png' ? 'image/png' : 'image/jpeg';
    if (mime !== expectedMime) {
      invalidFiles.push(basename);
      continue;
    }
    photos.set(stem, {
      dataUrl: `data:${mime};base64,${bytesToBase64(raw)}`,
      filename: basename,
    });
  }
  return { photos, invalidFiles };
}

async function readUploadRows(
  req: Request,
  aliases: Record<string, string>,
  requiredKeys: string[]
): Promise<{
  filename: string;
  rows: Array<{ rowNum: number; data: Record<string, string> }>;
  rowPhotos: Map<number, string>;
  zipBuffer: ArrayBuffer | null;
  overwriteExisting: boolean;
}> {
  const form = await req.formData();
  const rawFile = form.get('file') as unknown as { name?: string; arrayBuffer?: () => Promise<ArrayBuffer> } | null;
  if (!rawFile || typeof rawFile === 'string' || typeof rawFile.arrayBuffer !== 'function') {
    throw new ApiError(422, 'VALIDATION_ERROR', 'File upload is required.');
  }
  const rawZip = form.get('photos_zip') as unknown as { arrayBuffer?: () => Promise<ArrayBuffer> } | null;
  const zipBuffer =
    rawZip && typeof rawZip !== 'string' && typeof rawZip.arrayBuffer === 'function'
      ? await rawZip.arrayBuffer()
      : null;
  const overwriteRaw = form.get('overwrite_existing');
  const overwriteExisting = typeof overwriteRaw === 'string' && overwriteRaw.toLowerCase() === 'true';

  const filename = rawFile.name || 'upload.xlsx';
  const buf = await rawFile.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) throw new ApiError(400, 'EMPTY_FILE', 'Uploaded spreadsheet is empty.');
  const aoa = XLSX.utils.sheet_to_json<Array<string | number | boolean | null>>(sheet, { header: 1, defval: '' });
  if (aoa.length < 2) throw new ApiError(400, 'EMPTY_FILE', 'Spreadsheet must contain a header row and at least one data row.');

  const headerRow = aoa[0].map((h) => String(h ?? '').trim().toLowerCase());
  const colIndexByKey = new Map<string, number>();
  headerRow.forEach((h, idx) => {
    const mapped = aliases[h];
    if (mapped && !colIndexByKey.has(mapped)) colIndexByKey.set(mapped, idx);
  });

  const missing = requiredKeys.filter((k) => !colIndexByKey.has(k));
  if (missing.length > 0) {
    throw new ApiError(400, 'MISSING_COLUMNS', `Missing required columns: ${missing.join(', ')}`);
  }

  const rows: Array<{ rowNum: number; data: Record<string, string> }> = [];
  for (let i = 1; i < aoa.length; i++) {
    const raw = aoa[i];
    if (!raw || raw.every((cell) => String(cell ?? '').trim() === '')) continue;
    const rec: Record<string, string> = {};
    for (const [key, idx] of colIndexByKey.entries()) {
      rec[key] = String(raw[idx] ?? '').trim();
    }
    rows.push({ rowNum: i + 1, data: rec });
  }
  const rowPhotos = filename.toLowerCase().endsWith('.xlsx') ? extractXlsxRowPhotos(buf) : new Map<number, string>();
  return { filename, rows, rowPhotos, zipBuffer, overwriteExisting };
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------
adminRouter.get('/dashboard', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const { dateStr, timeStr, istIso } = getKolkataDateAndTime();
  const sessions = await ensureSessionsForDate(c.env.DB, dateStr, cateringId);

  const stCounts = await c.env.DB.prepare(
    `SELECT
       COUNT(*) AS total,
       SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active,
       SUM(CASE WHEN is_active = 1 AND food_category = 'VEG' THEN 1 ELSE 0 END) AS veg,
       SUM(CASE WHEN is_active = 1 AND food_category = 'NON_VEG' THEN 1 ELSE 0 END) AS non_veg
     FROM students
     WHERE catering_id = ?`
  )
    .bind(cateringId)
    .first<{ total: number; active: number | null; veg: number | null; non_veg: number | null }>();

  const totalStudents = stCounts?.total ?? 0;
  const activeStudents = stCounts?.active ?? 0;
  const vegStudents = stCounts?.veg ?? 0;
  const nonVegStudents = stCounts?.non_veg ?? 0;

  const sessionIds = sessions.map((s) => s.id);
  const placeholders = sessionIds.map(() => '?').join(',');
  const todayCols = sessionIds.length
    ? (
        await c.env.DB.prepare(
          `SELECT meal_session_id, food_category FROM meal_collections WHERE meal_session_id IN (${placeholders})`
        )
          .bind(...sessionIds)
          .all<{ meal_session_id: number; food_category: string }>()
      ).results
    : [];

  let activeMealType: string | null = null;
  const mealStats = sessions.map((s) => {
    const cols = todayCols.filter((col) => col.meal_session_id === s.id);
    const vegC = cols.filter((col) => col.food_category === 'VEG').length;
    const nonVegC = cols.filter((col) => col.food_category === 'NON_VEG').length;
    const isLive = s.is_enabled === 1 && timeStr >= s.start_time && timeStr <= s.end_time;
    if (isLive) activeMealType = s.meal_type;
    const eligible = s.is_enabled === 1 ? activeStudents : 0;
    return {
      meal_type: s.meal_type,
      meal_label: MEAL_LABELS[s.meal_type] || s.meal_type,
      timing_display: `${formatTime12h(s.start_time)} – ${formatTime12h(s.end_time)}`,
      is_enabled: s.is_enabled === 1,
      is_live: isLive,
      eligible,
      collected: cols.length,
      remaining: Math.max(0, eligible - cols.length),
      veg_collected: vegC,
      non_veg_collected: nonVegC,
    };
  });

  const rejRow = await c.env.DB.prepare(
    'SELECT COUNT(*) AS cnt FROM rejected_scan_attempts WHERE catering_id = ? AND substr(created_at, 1, 10) = ?'
  )
    .bind(cateringId, dateStr)
    .first<{ cnt: number }>();

  return c.json({
    success: true,
    data: {
      date: dateStr,
      server_time_ist: istIso,
      active_meal_type: activeMealType,
      total_students: totalStudents,
      active_students: activeStudents,
      veg_students: vegStudents,
      non_veg_students: nonVegStudents,
      total_distributed_today: todayCols.length,
      rejected_today: rejRow?.cnt ?? 0,
      meal_stats: mealStats,
    },
    message: 'Admin dashboard retrieved.',
  });
});

// ---------------------------------------------------------------------------
// Students CRUD + Bulk Delete + Excel/CSV Import & Export
// ---------------------------------------------------------------------------
adminRouter.get('/students', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const search = c.req.query('search')?.trim().toLowerCase() || '';
  const category = c.req.query('food_category')?.trim().toUpperCase() || '';
  const where: string[] = ['catering_id = ?'];
  const params: unknown[] = [cateringId];

  if (search) {
    const like = `%${search}%`;
    where.push('(LOWER(student_id) LIKE ? OR LOWER(name) LIKE ? OR LOWER(email) LIKE ? OR LOWER(department) LIKE ? OR LOWER(hostel_name) LIKE ?)');
    params.push(like, like, like, like, like);
  }
  if (category === 'VEG' || category === 'NON_VEG') {
    where.push('food_category = ?');
    params.push(category);
  }

  const sql = `SELECT * FROM students ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY student_id ASC`;
  const rows = await c.env.DB.prepare(sql).bind(...params).all<StudentRow>();
  const data = rows.results.map((s) => ({
    id: s.id,
    student_id: s.student_id,
    email: s.email,
    name: s.name,
    department: s.department,
    hostel_name: s.hostel_name,
    food_category: s.food_category,
    profile_photo_url: s.profile_photo_url ?? null,
    first_login_completed: s.first_login_completed === 1,
    account_status: s.account_status,
    is_active: s.is_active === 1,
    created_at: s.created_at,
  }));
  return c.json({ success: true, data, message: 'Students retrieved.' });
});

adminRouter.post('/students', async (c) => {
  const admin = c.get('user');
  const cateringId = requireAdminCateringId(c);
  const body = await c.req.json<{
    student_id?: string;
    name?: string;
    email?: string | null;
    department?: string;
    hostel_name?: string;
    food_category?: string;
    password?: string | null;
  }>();

  const sid = body.student_id?.trim().toUpperCase() || '';
  const name = body.name?.trim() || '';
  const dept = body.department?.trim() || '';
  const hostel = body.hostel_name?.trim() || '';
  const category = (body.food_category || 'VEG').toUpperCase();
  if (!ID_CODE_RE.test(sid) || name.length < 2 || dept.length < 1 || hostel.length < 1) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Valid student_id, name, department, and hostel_name are required.');
  }
  if (category !== 'VEG' && category !== 'NON_VEG') {
    throw new ApiError(422, 'VALIDATION_ERROR', 'food_category must be VEG or NON_VEG.');
  }
  const cleanEmail = (body.email?.trim() || defaultStudentEmail(sid)).toLowerCase();
  if (!EMAIL_RE.test(cleanEmail)) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Valid email address is required.');
  }

  const dupUser = await c.env.DB.prepare(
    'SELECT id FROM users WHERE catering_id = ? AND (LOWER(username) = ? OR LOWER(email) = ?)'
  )
    .bind(cateringId, sid.toLowerCase(), cleanEmail)
    .first<{ id: number }>();
  const dupStudent = await c.env.DB.prepare(
    'SELECT id FROM students WHERE catering_id = ? AND (UPPER(student_id) = ? OR LOWER(email) = ?)'
  )
    .bind(cateringId, sid, cleanEmail)
    .first<{ id: number }>();
  if (dupUser || dupStudent) {
    throw new ApiError(409, 'DUPLICATE_STUDENT', 'Student ID or email already exists.');
  }

  const rawPw = body.password?.trim() || defaultStudentPassword(sid);
  const pwHash = await hashPassword(rawPw);
  const nowIso = nowUtcIso();

  const uRes = await c.env.DB.prepare(
    `INSERT INTO users (catering_id, username, email, password_hash, role, account_status, first_login_completed, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'STUDENT', 'ACTIVE', 0, 1, ?, ?)`
  )
    .bind(cateringId, sid, cleanEmail, pwHash, nowIso, nowIso)
    .run();
  const userId = Number(uRes.meta.last_row_id);

  const sRes = await c.env.DB.prepare(
    `INSERT INTO students
     (catering_id, user_id, student_id, email, password_hash, name, department, hostel_name, food_category, first_login_completed, account_status, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'ACTIVE', 1, ?, ?)`
  )
    .bind(cateringId, userId, sid, cleanEmail, pwHash, name, dept, hostel, category, nowIso, nowIso)
    .run();

  await c.env.DB.prepare(
    `INSERT INTO audit_logs (catering_id, user_id, action, entity_type, entity_id, metadata_json, created_at)
     VALUES (?, ?, 'STUDENT_CREATED', 'Student', ?, ?, ?)`
  )
    .bind(cateringId, admin.id, String(sRes.meta.last_row_id), JSON.stringify({ student_id: sid, email: cleanEmail }), nowIso)
    .run();

  return c.json(
    {
      success: true,
      data: {
        id: Number(sRes.meta.last_row_id),
        student_id: sid,
        email: cleanEmail,
        name,
        department: dept,
        hostel_name: hostel,
        food_category: category,
        is_active: true,
      },
      message: `Student ${sid} created successfully.`,
    },
    201
  );
});

adminRouter.put('/students/:studentDbId', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const id = Number(c.req.param('studentDbId'));
  const st = await c.env.DB.prepare('SELECT * FROM students WHERE id = ? AND catering_id = ?')
    .bind(id, cateringId)
    .first<StudentRow>();
  if (!st) throw new ApiError(404, 'NOT_FOUND', 'Student not found.');

  const body = await c.req.json<{
    name?: string;
    email?: string;
    department?: string;
    hostel_name?: string;
    food_category?: string;
    is_active?: boolean;
    profile_photo_url?: string | null;
    remove_photo?: boolean;
  }>();

  const name = body.name?.trim() || st.name;
  const email = (body.email?.trim() || st.email).toLowerCase();
  const dept = body.department?.trim() || st.department;
  const hostel = body.hostel_name?.trim() || st.hostel_name;
  const category = (body.food_category || st.food_category).toUpperCase();
  const isActive = body.is_active !== undefined ? (body.is_active ? 1 : 0) : st.is_active;
  const accStatus = isActive === 1 ? 'ACTIVE' : 'INACTIVE';
  let nextPhotoUrl: string | null = st.profile_photo_url ?? null;
  if (body.remove_photo === true || body.profile_photo_url === null) {
    nextPhotoUrl = null;
  } else if (typeof body.profile_photo_url === 'string') {
    const cleanPhoto = body.profile_photo_url.trim();
    if (cleanPhoto === '') {
      nextPhotoUrl = null;
    } else {
      if (!isValidPhotoDataUrl(cleanPhoto)) {
        throw new ApiError(422, 'INVALID_PHOTO', 'Invalid photo format or size (max 512 KB JPEG/PNG/WebP).');
      }
      nextPhotoUrl = cleanPhoto;
    }
  }
  const nowIso = nowUtcIso();

  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE students SET name = ?, email = ?, department = ?, hostel_name = ?, food_category = ?, is_active = ?, account_status = ?, profile_photo_url = ?, updated_at = ? WHERE id = ?`
    ).bind(name, email, dept, hostel, category, isActive, accStatus, nextPhotoUrl, nowIso, id),
    c.env.DB.prepare(
      `UPDATE users SET email = ?, is_active = ?, account_status = ?, updated_at = ? WHERE id = ?`
    ).bind(email, isActive, accStatus, nowIso, st.user_id),
  ]);

  return c.json({
    success: true,
    data: {
      id,
      student_id: st.student_id,
      email,
      name,
      department: dept,
      hostel_name: hostel,
      food_category: category,
      is_active: isActive === 1,
      profile_photo_url: nextPhotoUrl,
    },
    message: `Student ${st.student_id} updated.`,
  });
});

adminRouter.patch('/students/:studentDbId/status', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const id = Number(c.req.param('studentDbId'));
  const st = await c.env.DB.prepare('SELECT * FROM students WHERE id = ? AND catering_id = ?')
    .bind(id, cateringId)
    .first<StudentRow>();
  if (!st) throw new ApiError(404, 'NOT_FOUND', 'Student not found.');
  const body = await c.req.json<{ is_active?: boolean }>().catch(() => ({} as { is_active?: boolean }));
  const active = typeof body.is_active === 'boolean' ? (body.is_active ? 1 : 0) : st.is_active === 1 ? 0 : 1;
  const statusStr = active === 1 ? 'ACTIVE' : 'INACTIVE';
  const nowIso = nowUtcIso();
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE students SET is_active = ?, account_status = ?, updated_at = ? WHERE id = ?').bind(
      active,
      statusStr,
      nowIso,
      id
    ),
    c.env.DB.prepare('UPDATE users SET is_active = ?, account_status = ?, updated_at = ? WHERE id = ?').bind(
      active,
      statusStr,
      nowIso,
      st.user_id
    ),
  ]);
  return c.json({
    success: true,
    data: { id, student_id: st.student_id, is_active: active === 1 },
    message: `Student ${st.student_id} ${active === 1 ? 'activated' : 'deactivated'}.`,
  });
});

async function permanentlyDeleteStudent(db: D1Database, st: StudentRow): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM meal_collections WHERE student_id = ?').bind(st.id),
    db.prepare('DELETE FROM meal_transactions WHERE student_id = ?').bind(st.id),
    db.prepare('DELETE FROM meal_tokens WHERE student_id = ?').bind(st.id),
    db.prepare('DELETE FROM otp_verifications WHERE student_id = ? OR user_id = ?').bind(st.id, st.user_id),
    db.prepare('DELETE FROM revoked_refresh_tokens WHERE user_id = ?').bind(st.user_id),
    db.prepare('UPDATE rejected_scan_attempts SET student_id = NULL WHERE student_id = ?').bind(st.id),
    db.prepare('DELETE FROM students WHERE id = ?').bind(st.id),
    db.prepare('DELETE FROM users WHERE id = ?').bind(st.user_id),
  ]);
}

adminRouter.delete('/students', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const body = await c.req.json<{ student_ids?: number[] }>();
  const ids = Array.isArray(body.student_ids) ? body.student_ids.map(Number).filter((n) => n > 0) : [];
  if (!ids.length) throw new ApiError(422, 'VALIDATION_ERROR', 'student_ids list is required.');

  const placeholders = ids.map(() => '?').join(',');
  const rows = await c.env.DB.prepare(`SELECT * FROM students WHERE catering_id = ? AND id IN (${placeholders})`)
    .bind(cateringId, ...ids)
    .all<StudentRow>();
  for (const st of rows.results) {
    await permanentlyDeleteStudent(c.env.DB, st);
  }
  return c.json({
    success: true,
    data: { deleted_count: rows.results.length, deleted_student_ids: rows.results.map((s) => s.student_id) },
    message: `Deleted ${rows.results.length} student(s).`,
  });
});

adminRouter.delete('/students/:studentDbId', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const id = Number(c.req.param('studentDbId'));
  const st = await c.env.DB.prepare('SELECT * FROM students WHERE id = ? AND catering_id = ?')
    .bind(id, cateringId)
    .first<StudentRow>();
  if (!st) throw new ApiError(404, 'NOT_FOUND', 'Student not found.');
  await permanentlyDeleteStudent(c.env.DB, st);
  return c.json({
    success: true,
    data: { id, student_id: st.student_id },
    message: `Student ${st.student_id} deleted permanently.`,
  });
});

// Student Excel Template / Export / Import / Bulk Delete
const STUDENT_ALIASES: Record<string, string> = {
  'student id': 'student_id',
  student_id: 'student_id',
  studentid: 'student_id',
  'roll no': 'student_id',
  'roll number': 'student_id',
  name: 'name',
  'student name': 'name',
  'full name': 'name',
  email: 'email',
  'email address': 'email',
  mail: 'email',
  department: 'department',
  dept: 'department',
  hostel: 'hostel_name',
  'hostel name': 'hostel_name',
  hostel_name: 'hostel_name',
  'food category': 'food_category',
  food_category: 'food_category',
  category: 'food_category',
  photo: 'photo',
  image: 'photo',
  'profile photo': 'photo',
};

adminRouter.get('/students/bulk-import/template', (c) => {
  const format = c.req.query('format');
  const buf =
    format === 'zip'
      ? toXlsxBytes(
          'Students',
          ['Student ID', 'Full Name', 'Email', 'Department', 'Hostel Name', 'Food Category'],
          [
            ['717825F201', 'Arjun Kumar', '717825f201@kce.ac.in', 'Computer Science', 'Emerald Hostel', 'VEG'],
            ['717825F202', 'Priya Sharma', '717825f202@kce.ac.in', 'Electronics', 'Pearl Hostel', 'NON_VEG'],
          ],
          [18, 24, 28, 20, 20, 16]
        )
      : toXlsxBytes(
          'Students',
          ['Student ID', 'Name', 'Department', 'Hostel', 'Food Category', 'Photo'],
          [
            ['717825F201', 'Arjun Kumar', 'Computer Science', 'Emerald Hostel', 'VEG', ''],
            ['717825F202', 'Priya Sharma', 'Electronics', 'Pearl Hostel', 'NON_VEG', ''],
          ],
          [18, 24, 20, 20, 16, 26]
        );
  return xlsxResponse(buf, 'fastavel_students_template.xlsx');
});

adminRouter.get('/students/export-excel', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const rows = await c.env.DB.prepare('SELECT * FROM students WHERE catering_id = ? ORDER BY student_id ASC')
    .bind(cateringId)
    .all<StudentRow>();
  const buf = toXlsxBytes(
    'Students Export',
    ['Student ID', 'Name', 'Email', 'Department', 'Hostel', 'Food Category', 'Status', 'Created At'],
    rows.results.map((s) => [
      s.student_id,
      s.name,
      s.email,
      s.department,
      s.hostel_name,
      s.food_category,
      s.is_active === 1 ? 'Active' : 'Inactive',
      s.created_at,
    ])
  );
  return xlsxResponse(buf, 'fastavel_students_export.xlsx');
});

const EMAIL_VALID_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

async function validateStudentImport(db: D1Database, req: Request, cateringId: number) {
  const { filename, rows, rowPhotos, zipBuffer, overwriteExisting } = await readUploadRows(req, STUDENT_ALIASES, [
    'student_id',
    'name',
    'department',
    'hostel_name',
    'food_category',
  ]);
  const { photos: zipPhotos, invalidFiles: invalidPhotoFiles } = extractZipPhotos(zipBuffer);
  const existingUsers = await db
    .prepare('SELECT id, LOWER(username) AS u, LOWER(email) AS e FROM users WHERE catering_id = ?')
    .bind(cateringId)
    .all<{ id: number; u: string; e: string }>();
  const existingStudents = await db
    .prepare('SELECT id, user_id, UPPER(student_id) AS sid FROM students WHERE catering_id = ?')
    .bind(cateringId)
    .all<{ id: number; user_id: number; sid: string }>();
  const dbUsernames = new Set(existingUsers.results.map((r) => r.u));
  const dbEmailToUserId = new Map(existingUsers.results.map((r) => [r.e, r.id]));
  const existingStudentBySid = new Map(existingStudents.results.map((r) => [r.sid, r]));
  const seenSids = new Set<string>();
  const seenEmails = new Set<string>();
  const matchedZipSids = new Set<string>();

  const validated = [];
  let validCount = 0;
  let invalidCount = 0;
  let duplicateCount = 0;

  for (const { rowNum, data } of rows) {
    const sid = (data.student_id || '').trim().toUpperCase();
    const name = (data.name || '').trim();
    const dept = (data.department || '').trim();
    const hostel = (data.hostel_name || '').trim();
    const catNorm = (data.food_category || '').trim().toUpperCase().replace(/[-\s]+/g, '_');
    const foodCategory = catNorm === 'VEG' || catNorm === 'NON_VEG' ? catNorm : '';
    const rawEmail = (data.email || '').trim();

    const zipHit = sid ? zipPhotos.get(sid) : undefined;
    if (zipHit) matchedZipSids.add(sid);
    const rowPhoto = zipHit?.dataUrl ?? rowPhotos.get(rowNum) ?? null;
    const photoFilename = zipHit?.filename ?? null;
    const photoStatus = rowPhoto ? 'matched' : 'missing';

    const errs: string[] = [];
    if (!ID_CODE_RE.test(sid)) errs.push('Invalid Student ID');
    let email = '';
    if (rawEmail) {
      if (!EMAIL_VALID_RE.test(rawEmail)) {
        errs.push(`Invalid email '${rawEmail}'`);
        email = rawEmail;
      } else {
        email = rawEmail.toLowerCase();
      }
    } else {
      email = sid ? defaultStudentEmail(sid) : '';
    }
    if (name.length < 2) errs.push('Name required');
    if (dept.length < 1) errs.push('Department required');
    if (hostel.length < 1) errs.push('Hostel required');
    if (!foodCategory) errs.push('Food Category must be VEG or NON_VEG');

    if (errs.length) {
      invalidCount++;
      validated.push({
        row_number: rowNum,
        student_id: sid,
        name,
        email,
        department: dept,
        hostel_name: hostel,
        food_category: foodCategory || data.food_category || '',
        profile_photo_url: rowPhoto,
        photo_status: photoStatus,
        photo_filename: photoFilename,
        action: 'skip',
        status: 'invalid',
        reason: errs.join('; '),
      });
      continue;
    }

    let dupReason: string | null = null;
    let action: 'create' | 'update' | 'skip' = 'create';
    const existingSt = existingStudentBySid.get(sid);
    if (seenSids.has(sid)) {
      dupReason = `Duplicate Student ID '${sid}' in file`;
    } else if (seenEmails.has(email)) {
      dupReason = `Duplicate email '${email}' in file`;
    } else if (existingSt) {
      if (!overwriteExisting) {
        dupReason = `Duplicate Student ID '${sid}' already exists`;
      } else {
        const ownerUid = dbEmailToUserId.get(email);
        if (ownerUid !== undefined && ownerUid !== existingSt.user_id) {
          dupReason = `Duplicate email '${email}' already belongs to another account`;
        } else {
          action = 'update';
        }
      }
    } else if (dbUsernames.has(sid.toLowerCase())) {
      dupReason = `Duplicate Student ID '${sid}' already exists`;
    } else if (dbEmailToUserId.has(email)) {
      dupReason = `Duplicate email '${email}' already exists`;
    }

    if (dupReason) {
      duplicateCount++;
      validated.push({
        row_number: rowNum,
        student_id: sid,
        name,
        email,
        department: dept,
        hostel_name: hostel,
        food_category: foodCategory,
        profile_photo_url: rowPhoto,
        photo_status: photoStatus,
        photo_filename: photoFilename,
        action: 'skip',
        status: 'duplicate',
        reason: dupReason,
      });
      continue;
    }

    seenSids.add(sid);
    seenEmails.add(email);
    validCount++;
    validated.push({
      row_number: rowNum,
      student_id: sid,
      name,
      email,
      department: dept,
      hostel_name: hostel,
      food_category: foodCategory,
      profile_photo_url: rowPhoto,
      photo_status: photoStatus,
      photo_filename: photoFilename,
      action,
      status: 'valid',
      reason: action === 'update' ? 'Will update existing student (explicitly confirmed)' : null,
    });
  }

  const unmatchedPhotos: string[] = [];
  for (const [stem, info] of zipPhotos.entries()) {
    if (!matchedZipSids.has(stem)) unmatchedPhotos.push(info.filename);
  }
  const matchedPhotoCount = validated.filter((r) => r.status === 'valid' && r.photo_status === 'matched').length;
  const missingPhotoCount = validated.filter((r) => r.status === 'valid' && r.photo_status === 'missing').length;

  return {
    filename,
    total_rows: validated.length,
    valid_count: validCount,
    invalid_count: invalidCount,
    duplicate_count: duplicateCount,
    skipped_count: invalidCount + duplicateCount,
    matched_photo_count: matchedPhotoCount,
    missing_photo_count: missingPhotoCount,
    unmatched_photos: unmatchedPhotos,
    invalid_photo_files: invalidPhotoFiles,
    validated,
  };
}

adminRouter.post('/students/bulk-import/preview', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const res = await validateStudentImport(c.env.DB, c.req.raw, cateringId);
  return c.json({
    success: true,
    data: {
      ...res,
      preview_truncated: false,
      preview_limit: 500,
      preview_rows: res.validated.slice(0, 500),
      rejected_rows: res.validated.filter((r) => r.status !== 'valid').slice(0, 500),
    },
    message: 'Student import preview completed.',
  });
});

adminRouter.post('/students/bulk-import/commit', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const res = await validateStudentImport(c.env.DB, c.req.raw, cateringId);
  const validRows = res.validated.filter((r) => r.status === 'valid');
  const createRows = validRows.filter((r) => r.action === 'create');
  const updateRows = validRows.filter((r) => r.action === 'update');
  const nowIso = nowUtcIso();

  for (const r of createRows) {
    const pwHash = await hashPassword(defaultStudentPassword(r.student_id));
    const uRes = await c.env.DB.prepare(
      `INSERT INTO users (catering_id, username, email, password_hash, role, account_status, first_login_completed, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'STUDENT', 'ACTIVE', 0, 1, ?, ?)`
    )
      .bind(cateringId, r.student_id, r.email, pwHash, nowIso, nowIso)
      .run();
    await c.env.DB.prepare(
      `INSERT INTO students (catering_id, user_id, student_id, email, password_hash, name, department, hostel_name, food_category, profile_photo_url, first_login_completed, account_status, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'ACTIVE', 1, ?, ?)`
    )
      .bind(
        cateringId,
        Number(uRes.meta.last_row_id),
        r.student_id,
        r.email,
        pwHash,
        r.name,
        r.department,
        r.hostel_name,
        r.food_category,
        r.profile_photo_url ?? null,
        nowIso,
        nowIso
      )
      .run();
  }

  for (const r of updateRows) {
    const st = await c.env.DB.prepare('SELECT id, user_id, profile_photo_url FROM students WHERE catering_id = ? AND UPPER(student_id) = ?')
      .bind(cateringId, r.student_id)
      .first<{ id: number; user_id: number; profile_photo_url: string | null }>();
    if (!st) continue;
    const nextPhoto = r.profile_photo_url ?? st.profile_photo_url ?? null;
    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE students SET name = ?, email = ?, department = ?, hostel_name = ?, food_category = ?, profile_photo_url = ?, updated_at = ? WHERE id = ?`
      ).bind(r.name, r.email, r.department, r.hostel_name, r.food_category, nextPhoto, nowIso, st.id),
      c.env.DB.prepare(`UPDATE users SET email = ?, updated_at = ? WHERE id = ?`).bind(r.email, nowIso, st.user_id),
    ]);
  }

  return c.json({
    success: true,
    data: {
      filename: res.filename,
      total_rows: res.total_rows,
      imported_count: createRows.length,
      updated_count: updateRows.length,
      valid_count: validRows.length,
      invalid_count: res.invalid_count,
      duplicate_count: res.duplicate_count,
      skipped_count: res.skipped_count,
      matched_photo_count: res.matched_photo_count,
      missing_photo_count: res.missing_photo_count,
      unmatched_photos: res.unmatched_photos,
      invalid_photo_files: res.invalid_photo_files,
      default_password: 'Last 6 characters of Student ID',
      skipped_rows: res.validated.filter((r) => r.status !== 'valid'),
    },
    message: `Imported ${createRows.length} student(s)${updateRows.length ? `, updated ${updateRows.length}` : ''}.`,
  });
});

function isValidPhotoDataUrl(dataUrl: string): boolean {
  const m = dataUrl.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return false;
  try {
    const bin = atob(m[2]);
    if (bin.length === 0 || bin.length > MAX_IMPORT_PHOTO_BYTES) return false;
    const bytes = new Uint8Array(Math.min(bin.length, 16));
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return detectImageMime(bytes) !== null;
  } catch {
    return false;
  }
}

adminRouter.post('/students/bulk-photos', async (c) => {
  const admin = c.get('user');
  const cateringId = requireAdminCateringId(c);
  const body = await c.req.json<{
    items?: Array<{ student_id?: string; photo_data_url?: string }>;
  }>();
  const items = Array.isArray(body.items) ? body.items : [];
  if (items.length === 0) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'At least one student photo item is required.');
  }

  let updatedCount = 0;
  let invalidCount = 0;
  const unmatchedIds: string[] = [];
  const nowIso = nowUtcIso();

  for (const item of items.slice(0, 100)) {
    const sid = (item.student_id || '').trim().toUpperCase();
    const dataUrl = (item.photo_data_url || '').trim();
    if (!sid || !isValidPhotoDataUrl(dataUrl)) {
      invalidCount++;
      continue;
    }
    const res = await c.env.DB.prepare(
      'UPDATE students SET profile_photo_url = ?, updated_at = ? WHERE catering_id = ? AND UPPER(student_id) = ?'
    )
      .bind(dataUrl, nowIso, cateringId, sid)
      .run();
    if ((res.meta.changes ?? 0) > 0) {
      updatedCount++;
    } else {
      unmatchedIds.push(sid);
    }
  }

  if (updatedCount > 0) {
    await c.env.DB.prepare(
      `INSERT INTO audit_logs (catering_id, user_id, action, entity_type, entity_id, metadata_json, created_at)
       VALUES (?, ?, 'STUDENTS_BULK_PHOTOS_UPLOADED', 'Student', 'bulk', ?, ?)`
    )
      .bind(
        cateringId,
        admin.id,
        JSON.stringify({ updated_count: updatedCount, invalid_count: invalidCount, unmatched_count: unmatchedIds.length }),
        nowIso
      )
      .run();
  }

  return c.json({
    success: true,
    data: {
      updated_count: updatedCount,
      invalid_count: invalidCount,
      unmatched_ids: unmatchedIds,
      total_submitted: items.length,
    },
    message: `Updated ${updatedCount} student photo(s).`,
  });
});

adminRouter.get('/students/bulk-delete/template', () => {
  const buf = toXlsxBytes('DeleteStudents', ['Student ID'], [['717825F201']]);
  return xlsxResponse(buf, 'fastavel_students_delete_template.xlsx');
});

adminRouter.post('/students/bulk-delete/preview', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const { filename, rows } = await readUploadRows(c.env.DB ? c.req.raw : c.req.raw, { 'student id': 'student_id', student_id: 'student_id' }, ['student_id']);
  const allSt = await c.env.DB.prepare('SELECT id, UPPER(student_id) AS sid, name, email, department FROM students WHERE catering_id = ?')
    .bind(cateringId)
    .all<{
    id: number;
    sid: string;
    name: string;
    email: string;
    department: string;
  }>();
  const bySid = new Map(allSt.results.map((s) => [s.sid, s]));
  const previewRows = rows.map(({ rowNum, data }) => {
    const sid = (data.student_id || '').trim().toUpperCase();
    const match = bySid.get(sid);
    return {
      row_number: rowNum,
      student_id: sid,
      name: match?.name || '',
      email: match?.email || '',
      department: match?.department || '',
      action: match ? 'delete' : 'not_found',
      status: match ? 'valid' : 'invalid',
      reason: match ? null : `Student ID '${sid}' not found`,
    };
  });
  const validCount = previewRows.filter((r) => r.status === 'valid').length;
  return c.json({
    success: true,
    data: {
      filename,
      total_rows: previewRows.length,
      valid_count: validCount,
      invalid_count: previewRows.length - validCount,
      skipped_count: previewRows.length - validCount,
      preview_rows: previewRows,
      rejected_rows: previewRows.filter((r) => r.status !== 'valid'),
    },
    message: 'Student bulk delete preview completed.',
  });
});

adminRouter.post('/students/bulk-delete/commit', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const { filename, rows } = await readUploadRows(c.req.raw, { 'student id': 'student_id', student_id: 'student_id' }, ['student_id']);
  const allSt = await c.env.DB.prepare('SELECT * FROM students WHERE catering_id = ?').bind(cateringId).all<StudentRow>();
  const bySid = new Map(allSt.results.map((s) => [s.student_id.toUpperCase(), s]));
  let deleted = 0;
  const skipped: Array<Record<string, unknown>> = [];
  for (const { rowNum, data } of rows) {
    const sid = (data.student_id || '').trim().toUpperCase();
    const st = bySid.get(sid);
    if (!st) {
      skipped.push({ row_number: rowNum, student_id: sid, status: 'invalid', reason: 'Not found' });
      continue;
    }
    await permanentlyDeleteStudent(c.env.DB, st);
    deleted++;
  }
  return c.json({
    success: true,
    data: { filename, total_rows: rows.length, deleted_count: deleted, skipped_count: skipped.length, skipped_rows: skipped },
    message: `Deleted ${deleted} student(s).`,
  });
});

// ---------------------------------------------------------------------------
// Food Servers CRUD + Excel/CSV Import & Export
// ---------------------------------------------------------------------------
adminRouter.get('/servers', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const rows = await c.env.DB.prepare('SELECT * FROM food_servers WHERE catering_id = ? ORDER BY server_code ASC')
    .bind(cateringId)
    .all<FoodServerRow>();
  return c.json({
    success: true,
    data: rows.results.map((s) => ({
      id: s.id,
      server_code: s.server_code,
      email: s.email,
      name: s.name,
      counter_name: s.counter_name,
      is_active: s.is_active === 1,
      created_at: s.created_at,
    })),
    message: 'Food servers retrieved.',
  });
});

adminRouter.post('/servers', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const body = await c.req.json<{
    server_code?: string;
    email?: string;
    name?: string;
    counter_name?: string;
    password?: string;
  }>();
  const code = body.server_code?.trim().toLowerCase() || '';
  const name = body.name?.trim() || '';
  const counter = body.counter_name?.trim() || 'Main Counter';
  const email = (body.email?.trim() || '').toLowerCase();
  const pw = body.password || '';
  if (!ID_CODE_RE.test(code) || name.length < 2 || (email && !EMAIL_RE.test(email)) || pw.length < 6) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Valid server_code, name, and password (>=6 chars) are required. If email is provided, it must be valid.');
  }

  const dup = email
    ? await c.env.DB.prepare(
        'SELECT id FROM users WHERE catering_id = ? AND (LOWER(username) = ? OR LOWER(email) = ?)'
      )
        .bind(cateringId, code, email)
        .first<{ id: number }>()
    : await c.env.DB.prepare('SELECT id FROM users WHERE catering_id = ? AND LOWER(username) = ?')
        .bind(cateringId, code)
        .first<{ id: number }>();
  if (dup) throw new ApiError(409, 'DUPLICATE_SERVER', 'Server code or email already exists.');

  const pwHash = await hashPassword(pw);
  const nowIso = nowUtcIso();
  const uRes = await c.env.DB.prepare(
    `INSERT INTO users (catering_id, username, email, password_hash, role, account_status, first_login_completed, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'FOOD_SERVER', 'ACTIVE', 0, 1, ?, ?)`
  )
    .bind(cateringId, code, email, pwHash, nowIso, nowIso)
    .run();
  const sRes = await c.env.DB.prepare(
    `INSERT INTO food_servers (catering_id, user_id, server_code, email, name, counter_name, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`
  )
    .bind(cateringId, Number(uRes.meta.last_row_id), code, email, name, counter, nowIso, nowIso)
    .run();

  return c.json(
    {
      success: true,
      data: { id: Number(sRes.meta.last_row_id), server_code: code, email, name, counter_name: counter, is_active: true },
      message: `Food server ${code} created successfully.`,
    },
    201
  );
});

adminRouter.put('/servers/:serverId', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const id = Number(c.req.param('serverId'));
  const srv = await c.env.DB.prepare('SELECT * FROM food_servers WHERE id = ? AND catering_id = ?')
    .bind(id, cateringId)
    .first<FoodServerRow>();
  if (!srv) throw new ApiError(404, 'NOT_FOUND', 'Food server not found.');
  const body = await c.req.json<{
    server_code?: string;
    name?: string;
    email?: string;
    counter_name?: string;
    is_active?: boolean;
    password?: string;
  }>();
  const serverCode = body.server_code?.trim() || srv.server_code;
  const name = body.name?.trim() || srv.name;
  const email = body.email !== undefined ? body.email.trim().toLowerCase() : (srv.email || '').toLowerCase();
  const counter = body.counter_name?.trim() || srv.counter_name;
  const active = body.is_active !== undefined ? (body.is_active ? 1 : 0) : srv.is_active;
  const newPassword = body.password?.trim() || '';
  if (!ID_CODE_RE.test(serverCode) || name.length < 2 || (email && !EMAIL_RE.test(email))) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Valid server code and name are required. If email is provided, it must be valid.');
  }
  if (newPassword && newPassword.length < 6) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Password must be at least 6 characters.');
  }
  const dup = email
    ? await c.env.DB.prepare(
        'SELECT id FROM users WHERE catering_id = ? AND (LOWER(username) = LOWER(?) OR LOWER(email) = ?) AND id != ?'
      )
        .bind(cateringId, serverCode, email, srv.user_id)
        .first<{ id: number }>()
    : await c.env.DB.prepare('SELECT id FROM users WHERE catering_id = ? AND LOWER(username) = LOWER(?) AND id != ?')
        .bind(cateringId, serverCode, srv.user_id)
        .first<{ id: number }>();
  if (dup) throw new ApiError(409, 'DUPLICATE_SERVER', 'Another account already uses this server code or email.');

  const nowIso = nowUtcIso();
  const statusStr = active === 1 ? 'ACTIVE' : 'INACTIVE';
  const userUpdateStmt = newPassword
    ? c.env.DB.prepare('UPDATE users SET username = ?, email = ?, password_hash = ?, is_active = ?, account_status = ?, updated_at = ? WHERE id = ?').bind(
        serverCode,
        email,
        await hashPassword(newPassword),
        active,
        statusStr,
        nowIso,
        srv.user_id
      )
    : c.env.DB.prepare('UPDATE users SET username = ?, email = ?, is_active = ?, account_status = ?, updated_at = ? WHERE id = ?').bind(
        serverCode,
        email,
        active,
        statusStr,
        nowIso,
        srv.user_id
      );

  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE food_servers SET server_code = ?, name = ?, email = ?, counter_name = ?, is_active = ?, updated_at = ? WHERE id = ?').bind(
      serverCode,
      name,
      email,
      counter,
      active,
      nowIso,
      id
    ),
    userUpdateStmt,
  ]);

  return c.json({
    success: true,
    data: { id, server_code: serverCode, email, name, counter_name: counter, is_active: active === 1 },
    message: `Food server ${serverCode} updated.`,
  });
});

adminRouter.patch('/servers/:serverId/status', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const id = Number(c.req.param('serverId'));
  const srv = await c.env.DB.prepare('SELECT * FROM food_servers WHERE id = ? AND catering_id = ?')
    .bind(id, cateringId)
    .first<FoodServerRow>();
  if (!srv) throw new ApiError(404, 'NOT_FOUND', 'Food server not found.');
  const body = await c.req.json<{ is_active?: boolean }>().catch(() => ({} as { is_active?: boolean }));
  const active = typeof body.is_active === 'boolean' ? (body.is_active ? 1 : 0) : srv.is_active === 1 ? 0 : 1;
  const nowIso = nowUtcIso();
  const statusStr = active === 1 ? 'ACTIVE' : 'INACTIVE';
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE food_servers SET is_active = ?, updated_at = ? WHERE id = ?').bind(active, nowIso, id),
    c.env.DB.prepare('UPDATE users SET is_active = ?, account_status = ?, updated_at = ? WHERE id = ?').bind(
      active,
      statusStr,
      nowIso,
      srv.user_id
    ),
  ]);
  return c.json({
    success: true,
    data: { id, server_code: srv.server_code, is_active: active === 1 },
    message: `Food server ${srv.server_code} ${active === 1 ? 'activated' : 'deactivated'}.`,
  });
});

async function permanentlyDeleteServer(db: D1Database, srv: FoodServerRow): Promise<void> {
  await db.batch([
    db.prepare('UPDATE meal_collections SET server_id = NULL WHERE server_id = ?').bind(srv.id),
    db.prepare('UPDATE meal_transactions SET server_id = NULL WHERE server_id = ?').bind(srv.id),
    db.prepare('UPDATE meal_tokens SET used_by_server_id = NULL WHERE used_by_server_id = ?').bind(srv.id),
    db.prepare('UPDATE rejected_scan_attempts SET server_id = NULL WHERE server_id = ?').bind(srv.id),
    db.prepare('DELETE FROM otp_verifications WHERE user_id = ?').bind(srv.user_id),
    db.prepare('DELETE FROM revoked_refresh_tokens WHERE user_id = ?').bind(srv.user_id),
    db.prepare('DELETE FROM food_servers WHERE id = ?').bind(srv.id),
    db.prepare('DELETE FROM users WHERE id = ?').bind(srv.user_id),
  ]);
}

adminRouter.delete('/servers/:serverId', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const id = Number(c.req.param('serverId'));
  const srv = await c.env.DB.prepare('SELECT * FROM food_servers WHERE id = ? AND catering_id = ?')
    .bind(id, cateringId)
    .first<FoodServerRow>();
  if (!srv) throw new ApiError(404, 'NOT_FOUND', 'Food server not found.');
  await permanentlyDeleteServer(c.env.DB, srv);
  return c.json({
    success: true,
    data: { id, server_code: srv.server_code },
    message: `Food server ${srv.server_code} deleted permanently.`,
  });
});

adminRouter.get('/servers/export-excel', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const rows = await c.env.DB.prepare('SELECT * FROM food_servers WHERE catering_id = ? ORDER BY server_code ASC')
    .bind(cateringId)
    .all<FoodServerRow>();
  const buf = toXlsxBytes(
    'Servers Export',
    ['Server ID', 'Name', 'Email', 'Counter', 'Status', 'Created At'],
    rows.results.map((s) => [s.server_code, s.name, s.email, s.counter_name, s.is_active === 1 ? 'Active' : 'Inactive', s.created_at])
  );
  return xlsxResponse(buf, 'fastavel_servers_export.xlsx');
});

adminRouter.get('/servers/bulk-import/template', () => {
  const buf = toXlsxBytes(
    'Servers',
    ['Server ID', 'Name', 'Email', 'Counter'],
    [
      ['server03', 'Karthik M', 'karthik.m@gmail.com', 'Counter C'],
      ['server04', 'Lakshmi N', 'lakshmi.n@gmail.com', 'Counter D'],
    ]
  );
  return xlsxResponse(buf, 'fastavel_servers_template.xlsx');
});

const SERVER_ALIASES: Record<string, string> = {
  'server id': 'server_code',
  server_id: 'server_code',
  serverid: 'server_code',
  'server code': 'server_code',
  server_code: 'server_code',
  username: 'server_code',
  name: 'name',
  'server name': 'name',
  email: 'email',
  'email address': 'email',
  counter: 'counter_name',
  'counter name': 'counter_name',
  counter_name: 'counter_name',
};

async function validateServerImport(db: D1Database, req: Request, cateringId: number) {
  const { filename, rows } = await readUploadRows(req, SERVER_ALIASES, ['server_code', 'name', 'email']);
  const existingUsers = await db
    .prepare('SELECT LOWER(username) AS u, LOWER(email) AS e FROM users WHERE catering_id = ?')
    .bind(cateringId)
    .all<{ u: string; e: string }>();
  const dbUsernames = new Set(existingUsers.results.map((r) => r.u));
  const dbEmails = new Set(existingUsers.results.map((r) => r.e));
  const seenCodes = new Set<string>();
  const seenEmails = new Set<string>();

  const validated = [];
  let validCount = 0;
  let invalidCount = 0;
  let duplicateCount = 0;

  for (const { rowNum, data } of rows) {
    const code = (data.server_code || '').trim().toLowerCase();
    const name = (data.name || '').trim();
    const email = (data.email || '').trim().toLowerCase();
    const counter = (data.counter_name || '').trim() || 'Main Counter';

    const errs: string[] = [];
    if (!ID_CODE_RE.test(code)) errs.push('Invalid Server ID');
    if (name.length < 2) errs.push('Name is required');
    if (!EMAIL_RE.test(email)) errs.push('Valid Email address is required');

    if (errs.length) {
      invalidCount++;
      validated.push({ row_number: rowNum, server_code: code, name, email, counter_name: counter, status: 'invalid', reason: errs.join('; ') });
      continue;
    }

    let dupReason: string | null = null;
    if (dbUsernames.has(code)) dupReason = `Duplicate Server ID '${code}' already exists`;
    else if (dbEmails.has(email)) dupReason = `Duplicate email '${email}' already exists`;
    else if (seenCodes.has(code)) dupReason = `Duplicate Server ID '${code}' in file`;
    else if (seenEmails.has(email)) dupReason = `Duplicate email '${email}' in file`;

    if (dupReason) {
      duplicateCount++;
      validated.push({ row_number: rowNum, server_code: code, name, email, counter_name: counter, status: 'duplicate', reason: dupReason });
      continue;
    }

    seenCodes.add(code);
    seenEmails.add(email);
    validCount++;
    validated.push({ row_number: rowNum, server_code: code, name, email, counter_name: counter, status: 'valid', reason: null });
  }

  return {
    filename,
    total_rows: validated.length,
    valid_count: validCount,
    invalid_count: invalidCount,
    duplicate_count: duplicateCount,
    skipped_count: invalidCount + duplicateCount,
    validated,
  };
}

adminRouter.post('/servers/bulk-import/preview', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const res = await validateServerImport(c.env.DB, c.req.raw, cateringId);
  return c.json({
    success: true,
    data: {
      ...res,
      preview_truncated: false,
      preview_limit: 500,
      preview_rows: res.validated.slice(0, 500),
      rejected_rows: res.validated.filter((r) => r.status !== 'valid').slice(0, 500),
    },
    message: 'Server import preview completed.',
  });
});

adminRouter.post('/servers/bulk-import/commit', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const res = await validateServerImport(c.env.DB, c.req.raw, cateringId);
  const validRows = res.validated.filter((r) => r.status === 'valid');
  const pwHash = await hashPassword('Server@1234');
  const nowIso = nowUtcIso();

  for (const r of validRows) {
    const uRes = await c.env.DB.prepare(
      `INSERT INTO users (catering_id, username, email, password_hash, role, account_status, first_login_completed, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'FOOD_SERVER', 'ACTIVE', 0, 1, ?, ?)`
    )
      .bind(cateringId, r.server_code, r.email, pwHash, nowIso, nowIso)
      .run();
    await c.env.DB.prepare(
      `INSERT INTO food_servers (catering_id, user_id, server_code, email, name, counter_name, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`
    )
      .bind(cateringId, Number(uRes.meta.last_row_id), r.server_code, r.email, r.name, r.counter_name, nowIso, nowIso)
      .run();
  }

  return c.json({
    success: true,
    data: {
      filename: res.filename,
      total_rows: res.total_rows,
      imported_count: validRows.length,
      valid_count: validRows.length,
      invalid_count: res.invalid_count,
      duplicate_count: res.duplicate_count,
      skipped_count: res.skipped_count,
      default_password: 'Server@1234',
      skipped_rows: res.validated.filter((r) => r.status !== 'valid'),
    },
    message: `Imported ${validRows.length} food server(s).`,
  });
});

adminRouter.get('/servers/bulk-delete/template', () => {
  const buf = toXlsxBytes('DeleteServers', ['Server ID'], [['server03']]);
  return xlsxResponse(buf, 'fastavel_servers_delete_template.xlsx');
});

adminRouter.post('/servers/bulk-delete/preview', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const { filename, rows } = await readUploadRows(c.req.raw, SERVER_ALIASES, ['server_code']);
  const all = await c.env.DB.prepare('SELECT * FROM food_servers WHERE catering_id = ?')
    .bind(cateringId)
    .all<FoodServerRow>();
  const byCode = new Map(all.results.map((s) => [s.server_code.toLowerCase(), s]));
  const previewRows = rows.map(({ rowNum, data }) => {
    const code = (data.server_code || '').trim().toLowerCase();
    const srv = byCode.get(code);
    return {
      row_number: rowNum,
      server_code: code,
      name: srv?.name || '',
      email: srv?.email || '',
      counter_name: srv?.counter_name || '',
      action: srv ? 'delete' : 'not_found',
      status: srv ? 'valid' : 'invalid',
      reason: srv ? null : `Server ID '${code}' not found`,
    };
  });
  const validCount = previewRows.filter((r) => r.status === 'valid').length;
  return c.json({
    success: true,
    data: {
      filename,
      total_rows: previewRows.length,
      valid_count: validCount,
      invalid_count: previewRows.length - validCount,
      skipped_count: previewRows.length - validCount,
      preview_rows: previewRows,
      rejected_rows: previewRows.filter((r) => r.status !== 'valid'),
    },
    message: 'Server bulk delete preview completed.',
  });
});

adminRouter.post('/servers/bulk-delete/commit', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const { filename, rows } = await readUploadRows(c.req.raw, SERVER_ALIASES, ['server_code']);
  const all = await c.env.DB.prepare('SELECT * FROM food_servers WHERE catering_id = ?')
    .bind(cateringId)
    .all<FoodServerRow>();
  const byCode = new Map(all.results.map((s) => [s.server_code.toLowerCase(), s]));
  let deleted = 0;
  const skipped: Array<Record<string, unknown>> = [];
  for (const { rowNum, data } of rows) {
    const code = (data.server_code || '').trim().toLowerCase();
    const srv = byCode.get(code);
    if (!srv) {
      skipped.push({ row_number: rowNum, server_code: code, status: 'invalid', reason: 'Not found' });
      continue;
    }
    await permanentlyDeleteServer(c.env.DB, srv);
    deleted++;
  }
  return c.json({
    success: true,
    data: { filename, total_rows: rows.length, deleted_count: deleted, skipped_count: skipped.length, skipped_rows: skipped },
    message: `Deleted ${deleted} food server(s).`,
  });
});

// ---------------------------------------------------------------------------
// Meal Configs & Weekly Timetable
// ---------------------------------------------------------------------------
adminRouter.get('/meal-configs', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const { dateStr, timeStr } = getKolkataDateAndTime();
  await ensureDefaultConfigs(c.env.DB, cateringId);
  const sessions = await ensureSessionsForDate(c.env.DB, dateStr, cateringId);
  const sessionByType = new Map(sessions.map((s) => [s.meal_type, s]));
  const configs = await c.env.DB.prepare('SELECT * FROM meal_session_configs WHERE catering_id = ?')
    .bind(cateringId)
    .all<{
    meal_type: string;
    display_name: string;
    start_time: string;
    end_time: string;
    is_enabled: number;
    veg_menu: string;
    non_veg_menu: string;
  }>();

  const sorted = configs.results.sort(
    (a, b) =>
      MEAL_ORDER.indexOf(a.meal_type as (typeof MEAL_ORDER)[number]) -
      MEAL_ORDER.indexOf(b.meal_type as (typeof MEAL_ORDER)[number])
  );

  const data = sorted.map((cfg) => {
    const s = sessionByType.get(cfg.meal_type);
    const startT = s?.start_time || cfg.start_time;
    const endT = s?.end_time || cfg.end_time;
    const enabled = (s ? s.is_enabled : cfg.is_enabled) === 1;
    return {
      meal_type: cfg.meal_type,
      display_name: cfg.display_name,
      start_time: formatTime24h(startT),
      end_time: formatTime24h(endT),
      timing_display: `${formatTime12h(startT)} – ${formatTime12h(endT)}`,
      is_enabled: enabled,
      is_live_now: enabled && timeStr >= startT && timeStr <= endT,
      veg_menu: s ? s.veg_menu : cfg.veg_menu,
      non_veg_menu: s ? s.non_veg_menu : cfg.non_veg_menu,
    };
  });
  return c.json({ success: true, data, message: 'Meal session configurations retrieved.' });
});

adminRouter.put('/meal-configs/:mealType', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const mealType = c.req.param('mealType').toUpperCase().trim();
  if (!MEAL_ORDER.includes(mealType as (typeof MEAL_ORDER)[number])) {
    throw new ApiError(400, 'INVALID_MEAL_TYPE', 'Invalid meal type.');
  }
  const body = await c.req.json<{
    start_time: string;
    end_time: string;
    is_enabled: boolean;
    veg_menu?: string;
    non_veg_menu?: string;
  }>();
  const startT = parseHhmm(body.start_time);
  const endT = parseHhmm(body.end_time);
  if (startT >= endT) {
    throw new ApiError(400, 'INVALID_TIME_RANGE', 'End time must be after start time.');
  }

  await ensureDefaultConfigs(c.env.DB, cateringId);
  const cfg = await c.env.DB.prepare('SELECT display_name FROM meal_session_configs WHERE catering_id = ? AND meal_type = ?')
    .bind(cateringId, mealType)
    .first<{ display_name: string }>();
  if (!cfg) throw new ApiError(404, 'NOT_FOUND', 'Meal config not found.');

  const enabled = body.is_enabled ? 1 : 0;
  const vegMenu = (body.veg_menu || '').trim();
  const nonVegMenu = (body.non_veg_menu || '').trim();
  const nowIso = nowUtcIso();
  const { dateStr } = getKolkataDateAndTime();

  await c.env.DB.batch([
    c.env.DB.prepare(
      'UPDATE meal_session_configs SET start_time = ?, end_time = ?, is_enabled = ?, veg_menu = ?, non_veg_menu = ?, updated_at = ? WHERE catering_id = ? AND meal_type = ?'
    ).bind(startT, endT, enabled, vegMenu, nonVegMenu, nowIso, cateringId, mealType),
    c.env.DB.prepare(
      'UPDATE meal_sessions SET start_time = ?, end_time = ?, is_enabled = ?, veg_menu = ?, non_veg_menu = ? WHERE catering_id = ? AND session_date = ? AND meal_type = ?'
    ).bind(startT, endT, enabled, vegMenu, nonVegMenu, cateringId, dateStr, mealType),
  ]);

  return c.json({
    success: true,
    data: {
      meal_type: mealType,
      display_name: cfg.display_name,
      start_time: formatTime24h(startT),
      end_time: formatTime24h(endT),
      timing_display: `${formatTime12h(startT)} – ${formatTime12h(endT)}`,
      is_enabled: enabled === 1,
      veg_menu: vegMenu,
      non_veg_menu: nonVegMenu,
    },
    message: `${cfg.display_name} session updated successfully.`,
  });
});

adminRouter.get('/weekly-timetable', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const data = await getAdminWeeklyTimetable(c.env.DB, cateringId);
  return c.json({ success: true, data, message: 'Weekly meal timetable retrieved.' });
});

adminRouter.put('/weekly-timetable', async (c) => {
  const admin = c.get('user');
  const cateringId = requireAdminCateringId(c);
  const body = await c.req.json<{
    entries: Array<{
      day_of_week: number;
      meal_type: string;
      meal_date?: string;
      regular_dish?: string;
      veg_dish?: string;
      non_veg_dish?: string;
      veg_special_dish?: string;
      non_veg_special_dish?: string;
      special_dish?: string;
      special_dish_available?: boolean;
    }>;
    publish: boolean;
  }>();
  const data = await saveWeeklyTimetable(c.env.DB, body.entries || [], Boolean(body.publish), admin.id, cateringId);
  return c.json({
    success: true,
    data,
    message: body.publish ? 'Weekly meal timetable published to students.' : 'Weekly meal timetable draft saved.',
  });
});

// ---------------------------------------------------------------------------
// Collections, Rejected Attempts & Audit Logs
// ---------------------------------------------------------------------------
async function queryCollections(db: D1Database, cateringId: number, sessionDate?: string, mealType?: string, foodCategory?: string) {
  const where: string[] = ['mc.catering_id = ?'];
  const params: unknown[] = [cateringId];
  if (sessionDate) {
    where.push('ms.session_date = ?');
    params.push(sessionDate);
  }
  if (mealType) {
    where.push('mc.meal_type = ?');
    params.push(mealType.toUpperCase());
  }
  if (foodCategory) {
    where.push('mc.food_category = ?');
    params.push(foodCategory.toUpperCase());
  }
  const sql = `
    SELECT mc.id AS collection_id, mc.meal_type, mc.food_category, mc.collected_at,
           ms.session_date, st.student_id, st.name AS student_name, st.department, st.hostel_name,
           fs.name AS server_name
    FROM meal_collections mc
    JOIN meal_sessions ms ON ms.id = mc.meal_session_id
    JOIN students st ON st.id = mc.student_id
    LEFT JOIN food_servers fs ON fs.id = mc.server_id
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY mc.collected_at DESC
    LIMIT 500
  `;
  return (
    await db.prepare(sql).bind(...params).all<{
      collection_id: number;
      meal_type: string;
      food_category: string;
      collected_at: string;
      session_date: string;
      student_id: string;
      student_name: string;
      department: string;
      hostel_name: string;
      server_name: string | null;
    }>()
  ).results;
}

adminRouter.get('/collections', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const rows = await queryCollections(
    c.env.DB,
    cateringId,
    c.req.query('session_date'),
    c.req.query('meal_type'),
    c.req.query('food_category')
  );
  return c.json({
    success: true,
    data: rows.map((r) => ({ ...r, meal_label: MEAL_LABELS[r.meal_type] || r.meal_type })),
    message: 'Meal collections retrieved.',
  });
});

adminRouter.get('/collections/export', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const rows = await queryCollections(
    c.env.DB,
    cateringId,
    c.req.query('session_date'),
    c.req.query('meal_type'),
    c.req.query('food_category')
  );
  return toCsvResponse(
    ['Collection ID', 'Date', 'Meal', 'Student ID', 'Student Name', 'Department', 'Hostel', 'Food Category', 'Served By', 'Collected At'],
    rows.map((r) => [
      r.collection_id,
      r.session_date,
      MEAL_LABELS[r.meal_type] || r.meal_type,
      r.student_id,
      r.student_name,
      r.department,
      r.hostel_name,
      r.food_category,
      r.server_name || 'Mess Counter',
      r.collected_at,
    ]),
    'fastavel_collections_report.csv'
  );
});

async function queryRejectedAttempts(db: D1Database, cateringId: number) {
  return (
    await db
      .prepare(
        `SELECT r.id, r.reason, r.detail, r.meal_type, r.ip_address, r.created_at,
                st.student_id, st.name AS student_name, fs.name AS server_name
         FROM rejected_scan_attempts r
         LEFT JOIN students st ON st.id = r.student_id
         LEFT JOIN food_servers fs ON fs.id = r.server_id
         WHERE r.catering_id = ?
         ORDER BY r.created_at DESC
         LIMIT 200`
      )
      .bind(cateringId)
      .all<{
        id: number;
        reason: string;
        detail: string;
        meal_type: string | null;
        ip_address: string | null;
        created_at: string;
        student_id: string | null;
        student_name: string | null;
        server_name: string | null;
      }>()
  ).results;
}

adminRouter.get('/rejected-attempts', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const rows = await queryRejectedAttempts(c.env.DB, cateringId);
  return c.json({ success: true, data: rows, message: 'Rejected scan attempts retrieved.' });
});

adminRouter.get('/rejected-attempts/export', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const rows = await queryRejectedAttempts(c.env.DB, cateringId);
  return toCsvResponse(
    ['ID', 'Reason', 'Detail', 'Meal Type', 'Student ID', 'Student Name', 'Server', 'IP', 'Timestamp'],
    rows.map((r) => [r.id, r.reason, r.detail, r.meal_type, r.student_id, r.student_name, r.server_name, r.ip_address, r.created_at]),
    'fastavel_rejected_attempts.csv'
  );
});

adminRouter.get('/audit-logs', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const rows = await c.env.DB.prepare('SELECT * FROM audit_logs WHERE catering_id = ? ORDER BY created_at DESC LIMIT 200')
    .bind(cateringId)
    .all<{
    id: number;
    user_id: number | null;
    action: string;
    entity_type: string | null;
    entity_id: string | null;
    ip_address: string | null;
    metadata_json: string | null;
    created_at: string;
  }>();
  return c.json({
    success: true,
    data: rows.results.map((r) => ({
      id: r.id,
      user_id: r.user_id,
      action: r.action,
      entity_type: r.entity_type,
      entity_id: r.entity_id,
      ip_address: r.ip_address,
      metadata: r.metadata_json,
      created_at: r.created_at,
    })),
    message: 'Audit logs retrieved.',
  });
});

// ---------------------------------------------------------------------------
// Date-based Meal Menu Management & Manual Token Generation
// ---------------------------------------------------------------------------
adminRouter.get('/meal-menus', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const mealDate = c.req.query('meal_date')?.trim();
  const sql = mealDate
    ? 'SELECT * FROM date_meal_menus WHERE catering_id = ? AND meal_date = ? ORDER BY meal_date ASC, meal_type ASC'
    : 'SELECT * FROM date_meal_menus WHERE catering_id = ? ORDER BY meal_date ASC, meal_type ASC';
  const rows = mealDate
    ? await c.env.DB.prepare(sql).bind(cateringId, mealDate).all<{
        id: number;
        meal_date: string;
        meal_type: string;
        veg_dish: string;
        non_veg_dish: string;
        description: string;
        updated_at: string;
      }>()
    : await c.env.DB.prepare(sql).bind(cateringId).all<{
        id: number;
        meal_date: string;
        meal_type: string;
        veg_dish: string;
        non_veg_dish: string;
        description: string;
        updated_at: string;
      }>();

  return c.json({
    success: true,
    data: rows.results.map((r) => ({
      id: r.id,
      meal_date: r.meal_date,
      meal_type: r.meal_type,
      meal_label: MEAL_LABELS[r.meal_type] || r.meal_type,
      veg_dish: r.veg_dish,
      non_veg_dish: r.non_veg_dish,
      description: r.description,
      updated_at: r.updated_at,
    })),
    message: 'Meal menu entries retrieved.',
  });
});

adminRouter.post('/meal-menus', async (c) => {
  const admin = c.get('user');
  const cateringId = requireAdminCateringId(c);
  const body = await c.req.json<{
    meal_date?: string;
    meal_type?: string;
    veg_dish?: string;
    non_veg_dish?: string;
    description?: string;
  }>();
  const mealDate = body.meal_date?.trim() || '';
  const mealType = (body.meal_type || '').toUpperCase().trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(mealDate) || !MEAL_ORDER.includes(mealType as (typeof MEAL_ORDER)[number])) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Valid meal_date (YYYY-MM-DD) and meal_type are required.');
  }

  const existing = await c.env.DB.prepare('SELECT id FROM date_meal_menus WHERE catering_id = ? AND meal_date = ? AND meal_type = ?')
    .bind(cateringId, mealDate, mealType)
    .first<{ id: number }>();
  if (existing) {
    throw new ApiError(
      409,
      'DUPLICATE_MENU_ENTRY',
      `A menu entry for ${mealDate} (${MEAL_LABELS[mealType] || mealType}) already exists.`
    );
  }

  const veg = (body.veg_dish || '').trim();
  const nonVeg = (body.non_veg_dish || '').trim();
  const desc = (body.description || '').trim();
  const nowIso = nowUtcIso();

  const res = await c.env.DB.prepare(
    `INSERT INTO date_meal_menus (catering_id, meal_date, meal_type, veg_dish, non_veg_dish, description, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(cateringId, mealDate, mealType, veg, nonVeg, desc, nowIso, nowIso)
    .run();

  await c.env.DB.prepare(
    `INSERT INTO audit_logs (catering_id, user_id, action, entity_type, entity_id, metadata_json, created_at)
     VALUES (?, ?, 'DATE_MEAL_MENU_CREATED', 'DateMealMenu', ?, ?, ?)`
  )
    .bind(cateringId, admin.id, String(res.meta.last_row_id), JSON.stringify({ meal_date: mealDate, meal_type: mealType }), nowIso)
    .run();

  return c.json(
    {
      success: true,
      data: {
        id: Number(res.meta.last_row_id),
        meal_date: mealDate,
        meal_type: mealType,
        meal_label: MEAL_LABELS[mealType] || mealType,
        veg_dish: veg,
        non_veg_dish: nonVeg,
        description: desc,
        updated_at: nowIso,
      },
      message: 'Meal menu entry saved.',
    },
    201
  );
});

adminRouter.put('/meal-menus/:menuId', async (c) => {
  const admin = c.get('user');
  const cateringId = requireAdminCateringId(c);
  const id = Number(c.req.param('menuId'));
  const existing = await c.env.DB.prepare('SELECT * FROM date_meal_menus WHERE id = ? AND catering_id = ?')
    .bind(id, cateringId)
    .first<{ id: number }>();
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Menu entry not found.');

  const body = await c.req.json<{
    meal_date?: string;
    meal_type?: string;
    veg_dish?: string;
    non_veg_dish?: string;
    description?: string;
  }>();
  const mealDate = body.meal_date?.trim() || '';
  const mealType = (body.meal_type || '').toUpperCase().trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(mealDate) || !MEAL_ORDER.includes(mealType as (typeof MEAL_ORDER)[number])) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Valid meal_date and meal_type are required.');
  }

  const conflict = await c.env.DB.prepare(
    'SELECT id FROM date_meal_menus WHERE catering_id = ? AND meal_date = ? AND meal_type = ? AND id != ?'
  )
    .bind(cateringId, mealDate, mealType, id)
    .first<{ id: number }>();
  if (conflict) {
    throw new ApiError(409, 'DUPLICATE_MENU_ENTRY', `Another menu entry for ${mealDate} (${mealType}) already exists.`);
  }

  const veg = (body.veg_dish || '').trim();
  const nonVeg = (body.non_veg_dish || '').trim();
  const desc = (body.description || '').trim();
  const nowIso = nowUtcIso();

  await c.env.DB.prepare(
    `UPDATE date_meal_menus SET meal_date = ?, meal_type = ?, veg_dish = ?, non_veg_dish = ?, description = ?, updated_at = ? WHERE id = ? AND catering_id = ?`
  )
    .bind(mealDate, mealType, veg, nonVeg, desc, nowIso, id, cateringId)
    .run();

  await c.env.DB.prepare(
    `INSERT INTO audit_logs (catering_id, user_id, action, entity_type, entity_id, metadata_json, created_at)
     VALUES (?, ?, 'DATE_MEAL_MENU_UPDATED', 'DateMealMenu', ?, ?, ?)`
  )
    .bind(cateringId, admin.id, String(id), JSON.stringify({ meal_date: mealDate, meal_type: mealType }), nowIso)
    .run();

  return c.json({
    success: true,
    data: {
      id,
      meal_date: mealDate,
      meal_type: mealType,
      meal_label: MEAL_LABELS[mealType] || mealType,
      veg_dish: veg,
      non_veg_dish: nonVeg,
      description: desc,
      updated_at: nowIso,
    },
    message: 'Meal menu entry updated.',
  });
});

adminRouter.delete('/meal-menus/:menuId', async (c) => {
  const admin = c.get('user');
  const cateringId = requireAdminCateringId(c);
  const id = Number(c.req.param('menuId'));
  const existing = await c.env.DB.prepare('SELECT id, meal_date, meal_type FROM date_meal_menus WHERE id = ? AND catering_id = ?')
    .bind(id, cateringId)
    .first<{ id: number; meal_date: string; meal_type: string }>();
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Menu entry not found.');

  await c.env.DB.prepare('DELETE FROM date_meal_menus WHERE id = ? AND catering_id = ?').bind(id, cateringId).run();
  await c.env.DB.prepare(
    `INSERT INTO audit_logs (catering_id, user_id, action, entity_type, entity_id, metadata_json, created_at)
     VALUES (?, ?, 'DATE_MEAL_MENU_DELETED', 'DateMealMenu', ?, ?, ?)`
  )
    .bind(cateringId, admin.id, String(id), JSON.stringify(existing), nowUtcIso())
    .run();

  return c.json({ success: true, data: existing, message: 'Meal menu entry deleted.' });
});

adminRouter.post('/tokens/generate', async (c) => {
  const admin = c.get('user');
  const cateringId = requireAdminCateringId(c);
  const body = await c.req.json<{ meal_date?: string; meal_type?: string }>();
  const mealDate = body.meal_date?.trim() || '';
  const mealType = (body.meal_type || '').toUpperCase().trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(mealDate) || !MEAL_ORDER.includes(mealType as (typeof MEAL_ORDER)[number])) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Valid meal_date (YYYY-MM-DD) and meal_type are required.');
  }

  const sessions = await ensureSessionsForDate(c.env.DB, mealDate, cateringId);
  const session = sessions.find((s) => s.meal_type === mealType);
  if (!session) throw new ApiError(404, 'SESSION_NOT_FOUND', 'Meal session not found.');

  const utcDate = new Date(`${mealDate}T12:00:00Z`);
  const weekday = (utcDate.getUTCDay() + 6) % 7;
  const weeklyEntry = await c.env.DB.prepare(
    'SELECT * FROM weekly_menu_entries WHERE catering_id = ? AND day_of_week = ? AND meal_type = ?'
  )
    .bind(cateringId, weekday, mealType)
    .first<WeeklyMenuRow>();

  const { vegSpecialDish, nonVegSpecialDish } = resolveCategorySpecialDishes(weeklyEntry ?? undefined);
  if (!weeklyEntry || weeklyEntry.is_published !== 1 || (!vegSpecialDish && !nonVegSpecialDish)) {
    throw new ApiError(
      400,
      'SPECIAL_DISH_NOT_AVAILABLE',
      `No Special Dish configured for ${MEAL_LABELS[mealType] || mealType} on ${mealDate}. Regular dishes never generate QR tokens.`
    );
  }

  const activeStudents = await c.env.DB.prepare(
    "SELECT id, food_category FROM students WHERE catering_id = ? AND is_active = 1 AND account_status = 'ACTIVE'"
  )
    .bind(cateringId)
    .all<{ id: number; food_category: string }>();

  const existingTokens = await c.env.DB.prepare(
    "SELECT student_id, special_dish_name FROM meal_tokens WHERE meal_session_id = ? AND status IN ('ACTIVE', 'USED')"
  )
    .bind(session.id)
    .all<{ student_id: number; special_dish_name: string }>();
  const tokenPairs = new Set(existingTokens.results.map((r) => `${r.student_id}:${r.special_dish_name}`));

  const existingCols = await c.env.DB.prepare('SELECT student_id FROM meal_collections WHERE meal_session_id = ?')
    .bind(session.id)
    .all<{ student_id: number }>();
  const colStudentIds = new Set(existingCols.results.map((r) => r.student_id));

  const expiresAt = combineKolkataUtcIso(mealDate, session.end_time);
  const nowIso = nowUtcIso();
  let generatedCount = 0;
  let vegGeneratedCount = 0;
  let nonVegGeneratedCount = 0;
  let skippedCount = 0;

  for (const st of activeStudents.results) {
    const targetSpecial = st.food_category === 'NON_VEG' ? nonVegSpecialDish : vegSpecialDish;
    if (!targetSpecial) {
      continue;
    }

    await c.env.DB.prepare(
      `INSERT OR IGNORE INTO meal_transactions (catering_id, student_id, meal_id, meal_type, meal_date, collection_status)
       VALUES (?, ?, ?, ?, ?, 'Not Received')`
    )
      .bind(cateringId, st.id, session.id, mealType, mealDate)
      .run();

    if (tokenPairs.has(`${st.id}:${targetSpecial}`) || colStudentIds.has(st.id)) {
      skippedCount++;
      continue;
    }

    const rawToken = `FST-${crypto.randomUUID().replace(/-/g, '')}`;
    const tokenHash = await sha256Hex(rawToken);
    await c.env.DB.prepare(
      `INSERT INTO meal_tokens (catering_id, student_id, meal_session_id, token_hash, raw_token, special_dish_name, status, expires_at, generated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)`
    )
      .bind(cateringId, st.id, session.id, tokenHash, rawToken, targetSpecial, expiresAt, nowIso)
      .run();
    generatedCount++;
    if (st.food_category === 'NON_VEG') {
      nonVegGeneratedCount++;
    } else {
      vegGeneratedCount++;
    }
  }

  await c.env.DB.prepare(
    `INSERT INTO audit_logs (catering_id, user_id, action, entity_type, entity_id, metadata_json, created_at)
     VALUES (?, ?, 'ADMIN_TOKENS_GENERATED', 'MealSession', ?, ?, ?)`
  )
    .bind(
      cateringId,
      admin.id,
      String(session.id),
      JSON.stringify({
        meal_date: mealDate,
        meal_type: mealType,
        veg_special_dish: vegSpecialDish,
        non_veg_special_dish: nonVegSpecialDish,
        generated_count: generatedCount,
        veg_generated_count: vegGeneratedCount,
        non_veg_generated_count: nonVegGeneratedCount,
        skipped_count: skippedCount,
      }),
      nowIso
    )
    .run();

  const specialSummary = [vegSpecialDish && `Veg: ${vegSpecialDish}`, nonVegSpecialDish && `Non-Veg: ${nonVegSpecialDish}`]
    .filter(Boolean)
    .join(' / ');

  return c.json({
    success: true,
    data: {
      meal_date: mealDate,
      meal_type: mealType,
      meal_label: MEAL_LABELS[mealType] || mealType,
      special_dish: specialSummary,
      veg_special_dish: vegSpecialDish,
      non_veg_special_dish: nonVegSpecialDish,
      session_id: session.id,
      generated_count: generatedCount,
      veg_generated_count: vegGeneratedCount,
      non_veg_generated_count: nonVegGeneratedCount,
      skipped_count: skippedCount,
      total_active_students: activeStudents.results.length,
    },
    message: `Generated ${generatedCount} token(s) for ${MEAL_LABELS[mealType] || mealType} on ${mealDate}.`,
  });
});

// ---------------------------------------------------------------------------
// Stage 1 & Stage 2: Student Photo Collection & Bulk Photo Import
// ---------------------------------------------------------------------------
interface PhotoLinkRow {
  id: number;
  catering_id?: number;
  token: string;
  class_name: string;
  example_roll_number?: string;
  example_email?: string;
  is_active: number;
  expires_at: string | null;
  created_by_user_id: number | null;
  created_at: string;
}

interface PendingPhotoRow {
  id: number;
  collection_link_id: number;
  class_name?: string;
  roll_number: string;
  submitted_name: string;
  photo_data_url: string;
  original_filename: string;
  mime_type: string;
  file_size_bytes: number;
  status: string;
  imported_at: string | null;
  created_at: string;
}

function namesRoughlyMatch(submittedName: string, registeredName: string): boolean {
  const norm = (s: string) => (s.toLowerCase().match(/[a-z0-9]+/g) || []).join(' ');
  const sNorm = norm(submittedName);
  const rNorm = norm(registeredName);
  if (!sNorm || !rNorm) return false;
  if (sNorm === rNorm || sNorm.includes(rNorm) || rNorm.includes(sNorm)) return true;
  const sTokens = new Set(sNorm.split(' ').filter((t) => t.length >= 2));
  const rTokens = rNorm.split(' ').filter((t) => t.length >= 2);
  return rTokens.some((t) => sTokens.has(t));
}

function generateLinkToken(): string {
  const arr = new Uint8Array(18);
  crypto.getRandomValues(arr);
  return btoa(String.fromCharCode(...arr))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

adminRouter.post('/photo-collection/links', async (c) => {
  const admin = c.get('user');
  const cateringId = requireAdminCateringId(c);
  const body = await c.req
    .json<{
      class_name?: string;
      expires_in_days?: number | null;
      example_roll_number?: string;
      example_email?: string;
    }>()
    .catch(
      () =>
        ({} as {
          class_name?: string;
          expires_in_days?: number | null;
          example_roll_number?: string;
          example_email?: string;
        })
    );
  const className = (body.class_name || 'All Students').trim().replace(/\s+/g, ' ') || 'All Students';
  if (className.length < 2 || className.length > 120) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Class name must be 2–120 characters.');
  }

  const cleanExRoll = (body.example_roll_number || '').trim().toUpperCase();
  const cleanExEmail = (body.example_email || '').trim().toLowerCase();
  if (cleanExRoll && !ID_CODE_RE.test(cleanExRoll)) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Example Roll Number must be 2–40 alphanumeric characters.');
  }
  if (cleanExEmail && !EMAIL_RE.test(cleanExEmail)) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Please enter a valid Example College Email.');
  }

  // Reuse existing active non-expired link for this catering instead of creating duplicate links
  const existingLinks = await c.env.DB.prepare(
    'SELECT * FROM photo_collection_links WHERE catering_id = ? AND is_active = 1 ORDER BY created_at DESC'
  )
    .bind(cateringId)
    .all<PhotoLinkRow>();
  for (const existing of existingLinks.results) {
    if (!existing.expires_at || new Date(existing.expires_at).getTime() >= Date.now()) {
      const nextRoll = cleanExRoll || existing.example_roll_number || '717825F255';
      const nextEmail = cleanExEmail || existing.example_email || '717825f255@kce.ac.in';
      if (cleanExRoll || cleanExEmail) {
        await c.env.DB.prepare(
          'UPDATE photo_collection_links SET example_roll_number = ?, example_email = ? WHERE id = ?'
        )
          .bind(nextRoll, nextEmail, existing.id)
          .run();
      }
      const nextDomain = nextEmail.includes('@') ? `@${nextEmail.split('@', 2)[1]}` : '@kce.ac.in';
      const cnts = await c.env.DB.prepare(
        'SELECT status, COUNT(*) AS cnt FROM pending_student_photos WHERE collection_link_id = ? GROUP BY status'
      )
        .bind(existing.id)
        .all<{ status: string; cnt: number }>();
      const cmap = new Map(cnts.results.map((r) => [r.status, r.cnt]));
      return c.json({
        success: true,
        data: {
          id: existing.id,
          token: existing.token,
          class_name: existing.class_name,
          example_roll_number: nextRoll,
          example_email: nextEmail,
          email_domain: nextDomain,
          is_active: true,
          expires_at: existing.expires_at,
          created_at: existing.created_at,
          pending_count: cmap.get('PENDING') ?? 0,
          imported_count: cmap.get('IMPORTED') ?? 0,
          reused: true,
        },
        message: cleanExRoll || cleanExEmail ? 'Registration link settings updated.' : 'Using active photo collection link.',
      });
    }
  }

  let expiresAt: string | null = null;
  if (body.expires_in_days !== undefined && body.expires_in_days !== null) {
    const days = Number(body.expires_in_days);
    if (!Number.isFinite(days) || days < 1 || days > 365) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'Expiry days must be between 1 and 365.');
    }
    expiresAt = new Date(Date.now() + days * 86400 * 1000).toISOString();
  }

  const finalRoll = cleanExRoll || '717825F255';
  const finalEmail = cleanExEmail || '717825f255@kce.ac.in';
  const finalDomain = finalEmail.includes('@') ? `@${finalEmail.split('@', 2)[1]}` : '@kce.ac.in';
  const token = generateLinkToken();
  const nowIso = nowUtcIso();
  const ins = await c.env.DB.prepare(
    `INSERT INTO photo_collection_links (catering_id, token, class_name, example_roll_number, example_email, is_active, expires_at, created_by_user_id, created_at)
     VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)`
  )
    .bind(cateringId, token, className, finalRoll, finalEmail, expiresAt, admin.id, nowIso)
    .run();

  return c.json({
    success: true,
    data: {
      id: Number(ins.meta.last_row_id),
      token,
      class_name: className,
      example_roll_number: finalRoll,
      example_email: finalEmail,
      email_domain: finalDomain,
      is_active: true,
      expires_at: expiresAt,
      created_at: nowIso,
      pending_count: 0,
      imported_count: 0,
    },
    message: 'Photo collection link generated.',
  });
});

adminRouter.get('/photo-collection/links', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const links = await c.env.DB.prepare('SELECT * FROM photo_collection_links WHERE catering_id = ? ORDER BY created_at DESC')
    .bind(cateringId)
    .all<PhotoLinkRow>();
  const counts = await c.env.DB.prepare(
    'SELECT collection_link_id, status, COUNT(*) AS cnt FROM pending_student_photos WHERE catering_id = ? GROUP BY collection_link_id, status'
  )
    .bind(cateringId)
    .all<{ collection_link_id: number; status: string; cnt: number }>();

  const countMap = new Map<string, number>();
  for (const row of counts.results) {
    countMap.set(`${row.collection_link_id}:${row.status}`, row.cnt);
  }

  return c.json({
    success: true,
    data: links.results.map((l) => {
      const exEmail = l.example_email || '717825f255@kce.ac.in';
      const exDomain = exEmail.includes('@') ? `@${exEmail.split('@', 2)[1]}` : '@kce.ac.in';
      return {
        id: l.id,
        token: l.token,
        class_name: l.class_name,
        example_roll_number: l.example_roll_number || '717825F255',
        example_email: exEmail,
        email_domain: exDomain,
        is_active: l.is_active === 1,
        expires_at: l.expires_at,
        created_at: l.created_at,
        pending_count: countMap.get(`${l.id}:PENDING`) ?? 0,
        imported_count: countMap.get(`${l.id}:IMPORTED`) ?? 0,
      };
    }),
    message: 'Photo collection links loaded.',
  });
});

adminRouter.patch('/photo-collection/links/:linkId/toggle', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const linkId = Number(c.req.param('linkId'));
  const link = await c.env.DB.prepare('SELECT * FROM photo_collection_links WHERE id = ? AND catering_id = ?')
    .bind(linkId, cateringId)
    .first<PhotoLinkRow>();
  if (!link) throw new ApiError(404, 'NOT_FOUND', 'Photo collection link not found.');
  const nextActive = link.is_active === 1 ? 0 : 1;
  await c.env.DB.prepare('UPDATE photo_collection_links SET is_active = ? WHERE id = ? AND catering_id = ?')
    .bind(nextActive, linkId, cateringId)
    .run();
  return c.json({
    success: true,
    data: { id: linkId, is_active: nextActive === 1 },
    message: `Link ${nextActive === 1 ? 'activated' : 'deactivated'}.`,
  });
});

adminRouter.get('/photo-collection/pending', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const statusFilter = (c.req.query('status') || 'PENDING').toUpperCase();
  const linkIdParam = c.req.query('link_id');
  const clauses: string[] = ['p.catering_id = ?'];
  const binds: Array<string | number> = [cateringId];
  if (statusFilter !== 'ALL') {
    clauses.push('p.status = ?');
    binds.push(statusFilter);
  }
  if (linkIdParam) {
    clauses.push('p.collection_link_id = ?');
    binds.push(Number(linkIdParam));
  }
  const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await c.env.DB.prepare(
    `SELECT p.*, l.class_name
     FROM pending_student_photos p
     JOIN photo_collection_links l ON l.id = p.collection_link_id
     ${whereSql}
     ORDER BY p.created_at DESC, p.id DESC`
  )
    .bind(...binds)
    .all<PendingPhotoRow>();

  const studentsRes = await c.env.DB.prepare('SELECT id, student_id, name, profile_photo_url FROM students WHERE catering_id = ?')
    .bind(cateringId)
    .all<{
    id: number;
    student_id: string;
    name: string;
    profile_photo_url: string | null;
  }>();
  const studentsBySid = new Map(studentsRes.results.map((s) => [s.student_id.trim().toUpperCase(), s]));
  const seenRolls = new Set<string>();

  return c.json({
    success: true,
    data: rows.results.map((p) => {
      const roll = p.roll_number.trim().toUpperCase();
      const student = studentsBySid.get(roll);
      const isDup = p.status === 'PENDING' && seenRolls.has(roll);
      if (p.status === 'PENDING') seenRolls.add(roll);

      let matchStatus = 'MATCHED';
      let registeredName: string | null = null;
      let hasExistingPhoto = false;
      let nameMismatch = false;

      if (isDup) {
        matchStatus = 'DUPLICATE';
        registeredName = student?.name ?? null;
        hasExistingPhoto = Boolean(student?.profile_photo_url);
      } else if (!student) {
        matchStatus = 'UNMATCHED';
      } else {
        registeredName = student.name;
        hasExistingPhoto = Boolean(student.profile_photo_url);
        nameMismatch = !namesRoughlyMatch(p.submitted_name, student.name);
        matchStatus = hasExistingPhoto ? 'ALREADY_ASSIGNED' : 'MATCHED';
      }

      return {
        id: p.id,
        collection_link_id: p.collection_link_id,
        class_name: p.class_name || '',
        roll_number: p.roll_number,
        submitted_name: p.submitted_name,
        photo_data_url: p.photo_data_url,
        original_filename: p.original_filename,
        mime_type: p.mime_type,
        file_size_bytes: p.file_size_bytes,
        status: p.status,
        created_at: p.created_at,
        imported_at: p.imported_at,
        match_status: matchStatus,
        registered_name: registeredName,
        has_existing_photo: hasExistingPhoto,
        name_mismatch: nameMismatch,
      };
    }),
    message: 'Pending student photos loaded.',
  });
});

adminRouter.delete('/photo-collection/pending/:photoId', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const photoId = Number(c.req.param('photoId'));
  const res = await c.env.DB.prepare('DELETE FROM pending_student_photos WHERE id = ? AND catering_id = ?')
    .bind(photoId, cateringId)
    .run();
  if ((res.meta.changes ?? 0) === 0) {
    throw new ApiError(404, 'NOT_FOUND', 'Pending photo not found.');
  }
  return c.json({
    success: true,
    data: { id: photoId },
    message: 'Pending photo deleted.',
  });
});

adminRouter.post('/photo-collection/pending/bulk-delete', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const body = await c.req.json<{ pending_photo_ids?: number[] }>();
  const ids = Array.isArray(body.pending_photo_ids)
    ? body.pending_photo_ids.map((n) => Number(n)).filter((n) => Number.isFinite(n))
    : [];
  if (ids.length === 0) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'At least one pending photo ID is required.');
  }
  const placeholders = ids.map(() => '?').join(',');
  const res = await c.env.DB.prepare(`DELETE FROM pending_student_photos WHERE catering_id = ? AND id IN (${placeholders})`)
    .bind(cateringId, ...ids)
    .run();
  const deletedCount = res.meta.changes ?? 0;
  return c.json({
    success: true,
    data: { deleted_count: deletedCount },
    message: `Deleted ${deletedCount} pending photo(s).`,
  });
});

async function buildPendingPhotoImportPlan(
  db: D1Database,
  cateringId: number,
  pendingPhotoIds: number[] | undefined,
  overwriteExisting: boolean
) {
  let sql = `SELECT p.*, l.class_name
             FROM pending_student_photos p
             JOIN photo_collection_links l ON l.id = p.collection_link_id
             WHERE p.catering_id = ? AND p.status = 'PENDING'`;
  const binds: number[] = [cateringId];
  if (pendingPhotoIds && pendingPhotoIds.length > 0) {
    const placeholders = pendingPhotoIds.map(() => '?').join(',');
    sql += ` AND p.id IN (${placeholders})`;
    binds.push(...pendingPhotoIds);
  }
  sql += ' ORDER BY p.created_at DESC, p.id DESC';

  const pendingRes = await db.prepare(sql).bind(...binds).all<PendingPhotoRow>();
  const studentsRes = await db
    .prepare('SELECT id, student_id, name, profile_photo_url FROM students WHERE catering_id = ?')
    .bind(cateringId)
    .all<{ id: number; student_id: string; name: string; profile_photo_url: string | null }>();

  const studentsBySid = new Map(studentsRes.results.map((s) => [s.student_id.trim().toUpperCase(), s]));
  const seenRolls = new Set<string>();

  const items = [];
  let matchedCount = 0;
  let unmatchedCount = 0;
  let duplicateCount = 0;
  let alreadyAssignedCount = 0;
  let nameMismatchCount = 0;

  for (const p of pendingRes.results) {
    const roll = p.roll_number.trim().toUpperCase();
    const student = studentsBySid.get(roll);
    const isDuplicate = seenRolls.has(roll);
    seenRolls.add(roll);

    let matchStatus = 'MATCHED';
    let canImport = false;
    let reason = '';
    const registeredName = student?.name ?? null;
    const hasExistingPhoto = Boolean(student?.profile_photo_url);
    let nameMismatch = false;

    if (isDuplicate) {
      duplicateCount++;
      matchStatus = 'DUPLICATE';
      reason = `Duplicate pending submission for Roll Number ${roll}`;
    } else if (!student) {
      unmatchedCount++;
      matchStatus = 'UNMATCHED';
      reason = `No existing student found with Roll Number ${roll}`;
    } else {
      nameMismatch = !namesRoughlyMatch(p.submitted_name, student.name);
      if (nameMismatch) nameMismatchCount++;
      if (hasExistingPhoto && !overwriteExisting) {
        alreadyAssignedCount++;
        matchStatus = 'ALREADY_ASSIGNED';
        reason = 'Student already has a profile photo (confirm overwrite to replace)';
      } else {
        matchedCount++;
        matchStatus = 'MATCHED';
        canImport = true;
        reason = nameMismatch
          ? 'Matched (Name differs from registered name — please verify)'
          : 'Matched by Roll Number';
      }
    }

    items.push({
      pending_id: p.id,
      class_name: p.class_name || '',
      roll_number: roll,
      submitted_name: p.submitted_name,
      registered_name: registeredName,
      student_db_id: student?.id ?? null,
      photo_data_url: p.photo_data_url,
      original_filename: p.original_filename,
      has_existing_photo: hasExistingPhoto,
      name_mismatch: nameMismatch,
      match_status: matchStatus,
      can_import: canImport,
      reason,
    });
  }

  return {
    total_selected: items.length,
    matched_count: matchedCount,
    unmatched_count: unmatchedCount,
    duplicate_count: duplicateCount,
    already_assigned_count: alreadyAssignedCount,
    name_mismatch_count: nameMismatchCount,
    items,
  };
}

adminRouter.post('/photo-collection/import/preview', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const body = await c.req.json<{ pending_photo_ids?: number[]; overwrite_existing?: boolean }>();
  const ids = Array.isArray(body.pending_photo_ids)
    ? body.pending_photo_ids.map((n) => Number(n)).filter((n) => Number.isFinite(n))
    : undefined;
  const plan = await buildPendingPhotoImportPlan(c.env.DB, cateringId, ids, Boolean(body.overwrite_existing));
  return c.json({
    success: true,
    data: plan,
    message: 'Pending photo import preview ready.',
  });
});

adminRouter.post('/photo-collection/import/commit', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const body = await c.req.json<{ pending_photo_ids?: number[]; overwrite_existing?: boolean }>();
  const ids = Array.isArray(body.pending_photo_ids)
    ? body.pending_photo_ids.map((n) => Number(n)).filter((n) => Number.isFinite(n))
    : undefined;
  const plan = await buildPendingPhotoImportPlan(c.env.DB, cateringId, ids, Boolean(body.overwrite_existing));
  const importable = plan.items.filter((i) => i.can_import && i.student_db_id !== null);
  const nowIso = nowUtcIso();

  const importedItems = [];
  const failedItems = [];

  for (const item of importable) {
    try {
      await c.env.DB.batch([
        c.env.DB.prepare('UPDATE students SET profile_photo_url = ?, updated_at = ? WHERE id = ?').bind(
          item.photo_data_url,
          nowIso,
          item.student_db_id
        ),
        c.env.DB.prepare("UPDATE pending_student_photos SET status = 'IMPORTED', imported_at = ? WHERE id = ?").bind(
          nowIso,
          item.pending_id
        ),
      ]);
      importedItems.push(item);
    } catch {
      failedItems.push(item);
    }
  }

  const unmatchedItems = plan.items.filter((i) => i.match_status === 'UNMATCHED');
  const duplicateItems = plan.items.filter((i) => i.match_status === 'DUPLICATE');
  const skippedAssignedItems = plan.items.filter((i) => i.match_status === 'ALREADY_ASSIGNED');

  return c.json({
    success: true,
    data: {
      imported_count: importedItems.length,
      failed_count: failedItems.length + duplicateItems.length,
      unmatched_count: unmatchedItems.length,
      skipped_already_assigned_count: skippedAssignedItems.length,
      imported_items: importedItems,
      failed_items: [...failedItems, ...duplicateItems],
      unmatched_items: unmatchedItems,
    },
    message: `Imported ${importedItems.length} student photo(s).`,
  });
});

// ---------------------------------------------------------------------------
// Student Self-Registration Management & Dropdown Options
// ---------------------------------------------------------------------------
function optionTable(kind: string): 'departments' | 'academic_years' | 'hostels' {
  if (kind === 'departments') return 'departments';
  if (kind === 'years') return 'academic_years';
  if (kind === 'hostels') return 'hostels';
  throw new ApiError(404, 'INVALID_OPTION_KIND', 'Unknown option category.');
}

interface PendingRegRow {
  id: number;
  collection_link_id: number;
  student_id: string;
  name: string;
  email: string;
  department: string;
  year: string;
  food_category: string;
  hostel_name: string;
  photo_data_url: string;
  original_filename: string;
  status: string;
  rejection_reason: string | null;
  reviewed_at: string | null;
  created_at: string;
}

function serializeRegistration(r: PendingRegRow) {
  return {
    id: r.id,
    student_id: r.student_id,
    name: r.name,
    email: r.email,
    department: r.department,
    year: r.year,
    food_category: r.food_category,
    hostel_name: r.hostel_name,
    photo_data_url: r.photo_data_url || null,
    original_filename: r.original_filename,
    status: r.status,
    rejection_reason: r.rejection_reason,
    reviewed_at: r.reviewed_at,
    created_at: r.created_at,
  };
}

adminRouter.get('/registrations/options', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const [depts, years, hostels] = await Promise.all([
    c.env.DB.prepare('SELECT id, name, is_active FROM departments WHERE catering_id = ? ORDER BY name ASC')
      .bind(cateringId)
      .all<{
        id: number;
        name: string;
        is_active: number;
      }>(),
    c.env.DB.prepare('SELECT id, name, sort_order, is_active FROM academic_years WHERE catering_id = ? ORDER BY sort_order ASC, name ASC')
      .bind(cateringId)
      .all<{
        id: number;
        name: string;
        sort_order: number;
        is_active: number;
      }>(),
    c.env.DB.prepare('SELECT id, name, is_active FROM hostels WHERE catering_id = ? ORDER BY name ASC')
      .bind(cateringId)
      .all<{
        id: number;
        name: string;
        is_active: number;
      }>(),
  ]);
  return c.json({
    success: true,
    data: {
      departments: depts.results.map((d) => ({ id: d.id, name: d.name, is_active: d.is_active === 1 })),
      years: years.results.map((y) => ({
        id: y.id,
        name: y.name,
        sort_order: y.sort_order,
        is_active: y.is_active === 1,
      })),
      hostels: hostels.results.map((h) => ({ id: h.id, name: h.name, is_active: h.is_active === 1 })),
    },
    message: 'Registration options loaded.',
  });
});

adminRouter.post('/registrations/options/:kind', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const kind = c.req.param('kind');
  const table = optionTable(kind);
  const body = await c.req.json<{ name?: string; sort_order?: number }>();
  const cleanName = (body.name || '').trim().replace(/\s+/g, ' ');
  if (!cleanName || cleanName.length > 100) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Option name is required (max 100 chars).');
  }
  const dup = await c.env.DB.prepare(`SELECT id FROM ${table} WHERE catering_id = ? AND LOWER(name) = LOWER(?)`)
    .bind(cateringId, cleanName)
    .first<{ id: number }>();
  if (dup) throw new ApiError(409, 'DUPLICATE_OPTION', `'${cleanName}' already exists.`);

  const nowIso = nowUtcIso();
  const ins =
    table === 'academic_years'
      ? await c.env.DB.prepare(`INSERT INTO academic_years (catering_id, name, sort_order, is_active, created_at) VALUES (?, ?, ?, 1, ?)`)
          .bind(cateringId, cleanName, Number(body.sort_order ?? 0), nowIso)
          .run()
      : await c.env.DB.prepare(`INSERT INTO ${table} (catering_id, name, is_active, created_at) VALUES (?, ?, 1, ?)`)
          .bind(cateringId, cleanName, nowIso)
          .run();

  return c.json({
    success: true,
    data: { id: Number(ins.meta.last_row_id), name: cleanName, is_active: true },
    message: `Added '${cleanName}'.`,
  });
});

adminRouter.put('/registrations/options/:kind/:optionId', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const kind = c.req.param('kind');
  const table = optionTable(kind);
  const optionId = Number(c.req.param('optionId'));
  const existing = await c.env.DB.prepare(`SELECT * FROM ${table} WHERE id = ? AND catering_id = ?`)
    .bind(optionId, cateringId)
    .first<{ id: number; name: string; is_active: number; sort_order?: number }>();
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Option not found.');

  const body = await c.req.json<{ name?: string; is_active?: boolean; sort_order?: number }>();
  const nextName = body.name !== undefined ? body.name.trim().replace(/\s+/g, ' ') : existing.name;
  if (!nextName || nextName.length > 100) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Option name must be 1–100 chars.');
  }
  if (body.name !== undefined) {
    const dup = await c.env.DB.prepare(`SELECT id FROM ${table} WHERE catering_id = ? AND LOWER(name) = LOWER(?) AND id != ?`)
      .bind(cateringId, nextName, optionId)
      .first<{ id: number }>();
    if (dup) throw new ApiError(409, 'DUPLICATE_OPTION', `'${nextName}' already exists.`);
  }
  const nextActive = body.is_active !== undefined ? (body.is_active ? 1 : 0) : existing.is_active;

  if (table === 'academic_years') {
    const nextOrder = body.sort_order !== undefined ? Number(body.sort_order) : existing.sort_order ?? 0;
    await c.env.DB.prepare('UPDATE academic_years SET name = ?, is_active = ?, sort_order = ? WHERE id = ? AND catering_id = ?')
      .bind(nextName, nextActive, nextOrder, optionId, cateringId)
      .run();
  } else {
    await c.env.DB.prepare(`UPDATE ${table} SET name = ?, is_active = ? WHERE id = ? AND catering_id = ?`)
      .bind(nextName, nextActive, optionId, cateringId)
      .run();
  }

  return c.json({
    success: true,
    data: { id: optionId, name: nextName, is_active: nextActive === 1 },
    message: 'Option updated.',
  });
});

adminRouter.delete('/registrations/options/:kind/:optionId', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const table = optionTable(c.req.param('kind'));
  const optionId = Number(c.req.param('optionId'));
  const res = await c.env.DB.prepare(`DELETE FROM ${table} WHERE id = ? AND catering_id = ?`).bind(optionId, cateringId).run();
  if ((res.meta.changes ?? 0) === 0) throw new ApiError(404, 'NOT_FOUND', 'Option not found.');
  return c.json({ success: true, data: { id: optionId }, message: 'Option deleted.' });
});

adminRouter.get('/registrations', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const search = (c.req.query('search') || '').trim().toLowerCase();
  const department = (c.req.query('department') || '').trim();
  const year = (c.req.query('year') || '').trim();
  const statusFilter = (c.req.query('status') || 'ALL').trim().toUpperCase();

  const clauses: string[] = ['catering_id = ?'];
  const binds: Array<string | number> = [cateringId];
  if (statusFilter && statusFilter !== 'ALL') {
    clauses.push('status = ?');
    binds.push(statusFilter);
  }
  if (department) {
    clauses.push('LOWER(department) = LOWER(?)');
    binds.push(department);
  }
  if (year) {
    clauses.push('LOWER(year) = LOWER(?)');
    binds.push(year);
  }
  if (search) {
    clauses.push('(LOWER(student_id) LIKE ? OR LOWER(name) LIKE ? OR LOWER(email) LIKE ?)');
    const term = `%${search}%`;
    binds.push(term, term, term);
  }
  const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await c.env.DB.prepare(
    `SELECT * FROM pending_student_registrations ${whereSql} ORDER BY created_at DESC, id DESC`
  )
    .bind(...binds)
    .all<PendingRegRow>();

  return c.json({
    success: true,
    data: rows.results.map(serializeRegistration),
    message: 'Student registrations loaded.',
  });
});

async function approveSingleRegistrationD1(
  db: D1Database,
  reg: PendingRegRow,
  adminId: number,
  cateringId: number
): Promise<{ ok: boolean; reason?: string }> {
  if (reg.status !== 'PENDING') {
    return { ok: false, reason: `Registration ${reg.student_id} is already ${reg.status}.` };
  }
  const existingSid = await db
    .prepare(
      'SELECT id FROM students WHERE catering_id = ? AND UPPER(student_id) = ? UNION SELECT id FROM users WHERE catering_id = ? AND LOWER(username) = ? LIMIT 1'
    )
    .bind(cateringId, reg.student_id.toUpperCase(), cateringId, reg.student_id.toLowerCase())
    .first<{ id: number }>();
  if (existingSid) {
    return {
      ok: false,
      reason: `Student ID '${reg.student_id}' already exists in students database. Existing account preserved; please review.`,
    };
  }
  const existingEmail = await db
    .prepare(
      'SELECT id FROM users WHERE catering_id = ? AND LOWER(email) = ? UNION SELECT id FROM students WHERE catering_id = ? AND LOWER(email) = ? LIMIT 1'
    )
    .bind(cateringId, reg.email.toLowerCase(), cateringId, reg.email.toLowerCase())
    .first<{ id: number }>();
  if (existingEmail) {
    return {
      ok: false,
      reason: `College Email '${reg.email}' already exists in students database. Existing account preserved; please review.`,
    };
  }

  const pwHash = await hashPassword(defaultStudentPassword(reg.student_id));
  const nowIso = nowUtcIso();
  const uRes = await db
    .prepare(
      `INSERT INTO users (catering_id, username, email, password_hash, role, account_status, first_login_completed, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'STUDENT', 'ACTIVE', 0, 1, ?, ?)`
    )
    .bind(cateringId, reg.student_id, reg.email.toLowerCase(), pwHash, nowIso, nowIso)
    .run();

  await db.batch([
    db
      .prepare(
        `INSERT INTO students (catering_id, user_id, student_id, email, password_hash, name, department, year, hostel_name, food_category, profile_photo_url, first_login_completed, account_status, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'ACTIVE', 1, ?, ?)`
      )
      .bind(
        cateringId,
        Number(uRes.meta.last_row_id),
        reg.student_id,
        reg.email.toLowerCase(),
        pwHash,
        reg.name,
        reg.department,
        reg.year,
        reg.hostel_name,
        reg.food_category,
        reg.photo_data_url || null,
        nowIso,
        nowIso
      ),
    db
      .prepare(
        "UPDATE pending_student_registrations SET status = 'APPROVED', rejection_reason = NULL, reviewed_by_user_id = ?, reviewed_at = ? WHERE id = ? AND catering_id = ?"
      )
      .bind(adminId, nowIso, reg.id, cateringId),
  ]);
  return { ok: true };
}

adminRouter.post('/registrations/bulk-approve', async (c) => {
  const admin = c.get('user');
  const cateringId = requireAdminCateringId(c);
  const body = await c.req.json<{ registration_ids?: number[] }>();
  const ids = Array.isArray(body.registration_ids)
    ? body.registration_ids.map((n) => Number(n)).filter((n) => Number.isFinite(n))
    : [];
  if (ids.length === 0) throw new ApiError(422, 'VALIDATION_ERROR', 'At least one registration ID is required.');

  const placeholders = ids.map(() => '?').join(',');
  const regs = await c.env.DB.prepare(
    `SELECT * FROM pending_student_registrations WHERE catering_id = ? AND id IN (${placeholders}) ORDER BY id ASC`
  )
    .bind(cateringId, ...ids)
    .all<PendingRegRow>();

  const approvedIds: number[] = [];
  const conflicts: Array<{ id: number; student_id: string; reason: string }> = [];

  for (const reg of regs.results) {
    const res = await approveSingleRegistrationD1(c.env.DB, reg, admin.id, cateringId);
    if (res.ok) approvedIds.push(reg.id);
    else conflicts.push({ id: reg.id, student_id: reg.student_id, reason: res.reason || 'Conflict' });
  }

  return c.json({
    success: true,
    data: {
      approved_count: approvedIds.length,
      conflict_count: conflicts.length,
      approved_ids: approvedIds,
      conflicts,
    },
    message: `Approved ${approvedIds.length} registration(s); ${conflicts.length} conflict(s).`,
  });
});

adminRouter.post('/registrations/:regId/approve', async (c) => {
  const admin = c.get('user');
  const cateringId = requireAdminCateringId(c);
  const regId = Number(c.req.param('regId'));
  const reg = await c.env.DB.prepare('SELECT * FROM pending_student_registrations WHERE id = ? AND catering_id = ?')
    .bind(regId, cateringId)
    .first<PendingRegRow>();
  if (!reg) throw new ApiError(404, 'NOT_FOUND', 'Registration not found.');

  const res = await approveSingleRegistrationD1(c.env.DB, reg, admin.id, cateringId);
  if (!res.ok) throw new ApiError(409, 'REGISTRATION_CONFLICT', res.reason || 'Unable to approve registration.');

  const updated = await c.env.DB.prepare('SELECT * FROM pending_student_registrations WHERE id = ?')
    .bind(regId)
    .first<PendingRegRow>();
  return c.json({
    success: true,
    data: updated ? serializeRegistration(updated) : serializeRegistration({ ...reg, status: 'APPROVED' }),
    message: `Approved registration for ${reg.student_id}.`,
  });
});

adminRouter.post('/registrations/:regId/reject', async (c) => {
  const admin = c.get('user');
  const cateringId = requireAdminCateringId(c);
  const regId = Number(c.req.param('regId'));
  const reg = await c.env.DB.prepare('SELECT * FROM pending_student_registrations WHERE id = ? AND catering_id = ?')
    .bind(regId, cateringId)
    .first<PendingRegRow>();
  if (!reg) throw new ApiError(404, 'NOT_FOUND', 'Registration not found.');
  if (reg.status !== 'PENDING') throw new ApiError(409, 'INVALID_STATE', `Registration is already ${reg.status}.`);

  const body = await c.req.json<{ reason?: string }>().catch(() => ({} as { reason?: string }));
  const reason = (body.reason || '').trim() || 'Rejected by Admin';
  const nowIso = nowUtcIso();
  await c.env.DB.prepare(
    "UPDATE pending_student_registrations SET status = 'REJECTED', rejection_reason = ?, reviewed_by_user_id = ?, reviewed_at = ? WHERE id = ? AND catering_id = ?"
  )
    .bind(reason, admin.id, nowIso, regId, cateringId)
    .run();

  const updated = await c.env.DB.prepare('SELECT * FROM pending_student_registrations WHERE id = ?')
    .bind(regId)
    .first<PendingRegRow>();
  return c.json({
    success: true,
    data: updated ? serializeRegistration(updated) : serializeRegistration({ ...reg, status: 'REJECTED', rejection_reason: reason }),
    message: `Rejected registration for ${reg.student_id}.`,
  });
});

adminRouter.delete('/registrations/:regId', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const regId = Number(c.req.param('regId'));
  const res = await c.env.DB.prepare('DELETE FROM pending_student_registrations WHERE id = ? AND catering_id = ?')
    .bind(regId, cateringId)
    .run();
  if ((res.meta.changes ?? 0) === 0) throw new ApiError(404, 'NOT_FOUND', 'Registration not found.');
  return c.json({ success: true, data: { id: regId }, message: 'Registration deleted.' });
});

// ---------------------------------------------------------------------------
// Catering Profile & Settings (for Catering Admin)
// ---------------------------------------------------------------------------
adminRouter.get('/catering-profile', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const cat = await c.env.DB.prepare('SELECT * FROM caterings WHERE id = ?')
    .bind(cateringId)
    .first<{
      id: number;
      code: string;
      name: string;
      contact_email: string | null;
      contact_phone: string | null;
      address: string | null;
      status: string;
      is_active: number;
      created_at: string;
      updated_at: string;
    }>();
  if (!cat) throw new ApiError(404, 'NOT_FOUND', 'Catering not found.');
  const staffOtpRow = await c.env.DB.prepare(
    'SELECT setting_value FROM platform_settings WHERE setting_key = ?'
  )
    .bind(`catering_${cateringId}_staff_otp_enabled`)
    .first<{ setting_value: string }>();
  return c.json({
    success: true,
    data: {
      id: cat.id,
      code: cat.code,
      name: cat.name,
      contact_email: cat.contact_email,
      contact_phone: cat.contact_phone,
      address: cat.address,
      status: cat.status,
      is_active: cat.is_active === 1,
      staff_otp_enabled: staffOtpRow?.setting_value === '1',
      created_at: cat.created_at,
      updated_at: cat.updated_at,
    },
    message: 'Catering profile retrieved.',
  });
});

adminRouter.put('/catering-profile', async (c) => {
  const admin = c.get('user');
  const cateringId = requireAdminCateringId(c);
  const body = await c.req.json<{
    name?: string;
    contact_email?: string | null;
    contact_phone?: string | null;
    address?: string | null;
    staff_otp_enabled?: boolean;
  }>();
  const cat = await c.env.DB.prepare('SELECT * FROM caterings WHERE id = ?')
    .bind(cateringId)
    .first<{
      id: number;
      code: string;
      name: string;
      contact_email: string | null;
      contact_phone: string | null;
      address: string | null;
      status: string;
      is_active: number;
      created_at: string;
      updated_at: string;
    }>();
  if (!cat) throw new ApiError(404, 'NOT_FOUND', 'Catering not found.');

  const name = body.name !== undefined ? body.name.trim() : cat.name;
  if (name.length < 2) throw new ApiError(422, 'VALIDATION_ERROR', 'Catering name must be at least 2 characters.');
  const contactEmail = body.contact_email !== undefined ? body.contact_email?.trim().toLowerCase() || '' : cat.contact_email || '';
  const contactPhone = body.contact_phone !== undefined ? body.contact_phone?.trim() || '' : cat.contact_phone || '';
  const address = body.address !== undefined ? body.address?.trim() || '' : cat.address || '';
  const nowIso = nowUtcIso();

  await c.env.DB.prepare(
    'UPDATE caterings SET name = ?, contact_email = ?, contact_phone = ?, address = ?, updated_at = ? WHERE id = ?'
  )
    .bind(name, contactEmail, contactPhone, address, nowIso, cateringId)
    .run();

  const staffOtpKey = `catering_${cateringId}_staff_otp_enabled`;
  let staffOtpEnabled = false;
  if (typeof body.staff_otp_enabled === 'boolean') {
    staffOtpEnabled = body.staff_otp_enabled;
    await c.env.DB.prepare(
      `INSERT INTO platform_settings (setting_key, setting_value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = excluded.updated_at`
    )
      .bind(staffOtpKey, staffOtpEnabled ? '1' : '0', nowIso)
      .run();
  } else {
    const existingOtp = await c.env.DB.prepare(
      'SELECT setting_value FROM platform_settings WHERE setting_key = ?'
    )
      .bind(staffOtpKey)
      .first<{ setting_value: string }>();
    staffOtpEnabled = existingOtp?.setting_value === '1';
  }

  await c.env.DB.prepare(
    `INSERT INTO audit_logs (catering_id, user_id, action, entity_type, entity_id, metadata_json, created_at)
     VALUES (?, ?, 'CATERING_PROFILE_UPDATED', 'Catering', ?, ?, ?)`
  )
    .bind(cateringId, admin.id, String(cateringId), JSON.stringify({ name, staff_otp_enabled: staffOtpEnabled }), nowIso)
    .run();

  return c.json({
    success: true,
    data: {
      id: cateringId,
      code: cat.code,
      name,
      contact_email: contactEmail,
      contact_phone: contactPhone,
      address,
      status: cat.status,
      is_active: cat.is_active === 1,
      staff_otp_enabled: staffOtpEnabled,
      created_at: cat.created_at,
      updated_at: nowIso,
    },
    message: 'Catering profile updated.',
  });
});

adminRouter.get('/complaints', async (c) => {
  const cateringId = requireAdminCateringId(c);
  const statusFilter = (c.req.query('status') || '').trim().toUpperCase();
  const mealFilter = (c.req.query('meal_type') || '').trim().toUpperCase();

  let sql = `SELECT fc.id, fc.catering_id, fc.student_id, fc.student_roll_no, fc.student_name,
                    fc.meal_type, fc.meal_date, fc.subject, fc.description, fc.photo_url, fc.status,
                    fc.admin_reply, fc.resolved_at, fc.created_at, fc.updated_at,
                    s.department, s.hostel_name, s.food_category, s.profile_photo_url
             FROM food_complaints fc
             LEFT JOIN students s ON s.id = fc.student_id
             WHERE fc.catering_id = ?`;
  const binds: unknown[] = [cateringId];
  if (statusFilter && ['OPEN', 'IN_REVIEW', 'RESOLVED'].includes(statusFilter)) {
    sql += ' AND fc.status = ?';
    binds.push(statusFilter);
  }
  if (mealFilter && ['BREAKFAST', 'LUNCH', 'SNACKS', 'DINNER', 'GENERAL'].includes(mealFilter)) {
    sql += ' AND fc.meal_type = ?';
    binds.push(mealFilter);
  }
  sql += ' ORDER BY fc.created_at DESC LIMIT 200';

  const rows = await c.env.DB.prepare(sql).bind(...binds).all();
  return c.json({
    success: true,
    data: rows.results,
    message: 'Food complaints retrieved.',
  });
});

adminRouter.patch('/complaints/:complaintId', async (c) => {
  const admin = c.get('user');
  const cateringId = requireAdminCateringId(c);
  const id = Number(c.req.param('complaintId'));
  const existing = await c.env.DB.prepare('SELECT * FROM food_complaints WHERE id = ? AND catering_id = ?')
    .bind(id, cateringId)
    .first<{
      id: number;
      status: string;
      admin_reply: string;
      resolved_at: string | null;
    }>();
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Complaint not found.');

  const body = await c.req.json<{ status?: string; admin_reply?: string }>();
  const nextStatus = (body.status || existing.status).trim().toUpperCase();
  if (!['OPEN', 'IN_REVIEW', 'RESOLVED'].includes(nextStatus)) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Status must be OPEN, IN_REVIEW, or RESOLVED.');
  }
  const reply = body.admin_reply !== undefined ? body.admin_reply.trim().slice(0, 1000) : existing.admin_reply;
  const nowIso = nowUtcIso();
  const resolvedAt = nextStatus === 'RESOLVED' ? existing.resolved_at || nowIso : null;

  await c.env.DB.prepare(
    'UPDATE food_complaints SET status = ?, admin_reply = ?, resolved_at = ?, updated_at = ? WHERE id = ? AND catering_id = ?'
  )
    .bind(nextStatus, reply, resolvedAt, nowIso, id, cateringId)
    .run();

  await c.env.DB.prepare(
    `INSERT INTO audit_logs (catering_id, user_id, action, entity_type, entity_id, metadata_json, created_at)
     VALUES (?, ?, 'COMPLAINT_UPDATED', 'FoodComplaint', ?, ?, ?)`
  )
    .bind(cateringId, admin.id, String(id), JSON.stringify({ status: nextStatus }), nowIso)
    .run();

  return c.json({
    success: true,
    data: { id, status: nextStatus, admin_reply: reply, resolved_at: resolvedAt, updated_at: nowIso },
    message: 'Complaint updated successfully.',
  });
});

export default adminRouter;
