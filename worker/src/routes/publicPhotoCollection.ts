import { Hono } from 'hono';
import { ApiError, type AppVariables, type Env } from '../types';
import { nowUtcIso } from '../utils/time';

const publicPhotoRouter = new Hono<{ Bindings: Env; Variables: AppVariables }>();

const ROLL_NUMBER_RE = /^[A-Za-z0-9_-]{2,40}$/;
const EMAIL_FORMAT_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const MAX_PENDING_PHOTO_BYTES = 512 * 1024;

interface LinkRow {
  id: number;
  catering_id: number;
  token: string;
  class_name: string;
  example_roll_number?: string;
  example_email?: string;
  is_active: number;
  expires_at: string | null;
  created_at: string;
}

function resolveLinkEmailDomain(link: LinkRow): {
  exampleRoll: string;
  exampleEmail: string;
  emailDomain: string;
} {
  const exampleRoll = (link.example_roll_number || '717825F255').trim();
  const exampleEmail = (link.example_email || '717825f255@kce.ac.in').trim().toLowerCase();
  const emailDomain = exampleEmail.includes('@') ? `@${exampleEmail.split('@', 2)[1]}` : '@kce.ac.in';
  return { exampleRoll, exampleEmail, emailDomain };
}

function detectJpgOrPng(bytes: Uint8Array): 'image/jpeg' | 'image/png' | null {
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

async function getActiveLinkOrThrow(db: D1Database, token: string): Promise<LinkRow> {
  const cleanTok = (token || '').trim();
  const link = await db
    .prepare('SELECT * FROM photo_collection_links WHERE token = ?')
    .bind(cleanTok)
    .first<LinkRow>();
  if (!link) {
    throw new ApiError(404, 'LINK_NOT_FOUND', 'Photo collection link not found.');
  }
  if (link.is_active !== 1) {
    throw new ApiError(403, 'LINK_INACTIVE', 'This photo collection link has been deactivated by Admin.');
  }
  if (link.expires_at && new Date(link.expires_at).getTime() < Date.now()) {
    throw new ApiError(410, 'LINK_EXPIRED', 'This photo collection link has expired.');
  }
  return link;
}

publicPhotoRouter.get('/:token', async (c) => {
  const link = await getActiveLinkOrThrow(c.env.DB, c.req.param('token'));
  return c.json({
    success: true,
    data: {
      class_name: link.class_name,
      is_active: link.is_active === 1,
      expires_at: link.expires_at,
    },
    message: 'Photo collection link is active.',
  });
});

publicPhotoRouter.post('/:token/submit', async (c) => {
  const link = await getActiveLinkOrThrow(c.env.DB, c.req.param('token'));
  const form = await c.req.formData();
  const rawRoll = String(form.get('roll_number') ?? '').trim().toUpperCase();
  const rawName = String(form.get('student_name') ?? '').trim().replace(/\s+/g, ' ');
  const rawPhoto = form.get('photo') as unknown as {
    name?: string;
    arrayBuffer?: () => Promise<ArrayBuffer>;
  } | null;

  if (!ROLL_NUMBER_RE.test(rawRoll)) {
    throw new ApiError(422, 'INVALID_ROLL_NUMBER', 'Please enter a valid Student Roll Number.');
  }
  if (rawName.length < 2 || rawName.length > 120) {
    throw new ApiError(422, 'INVALID_NAME', 'Student Name must be 2–120 characters.');
  }
  if (!rawPhoto || typeof rawPhoto === 'string' || typeof rawPhoto.arrayBuffer !== 'function') {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Photo file upload is required.');
  }

  const student = await c.env.DB.prepare('SELECT id, student_id FROM students WHERE catering_id = ? AND UPPER(student_id) = ?')
    .bind(link.catering_id || 1, rawRoll)
    .first<{ id: number; student_id: string }>();
  if (!student) {
    throw new ApiError(404, 'ROLL_NUMBER_NOT_FOUND', `Roll Number '${rawRoll}' was not found in student records.`);
  }

  const existingPending = await c.env.DB.prepare(
    `SELECT id FROM pending_student_photos WHERE collection_link_id = ? AND UPPER(roll_number) = ? AND status = 'PENDING'`
  )
    .bind(link.id, rawRoll)
    .first<{ id: number }>();
  if (existingPending) {
    throw new ApiError(
      409,
      'DUPLICATE_SUBMISSION',
      `A photo for Roll Number '${rawRoll}' has already been submitted and is pending review.`
    );
  }

  const safeName = (rawPhoto.name || 'photo.jpg').trim();
  const dotIdx = safeName.lastIndexOf('.');
  const ext = dotIdx > 0 ? safeName.slice(dotIdx + 1).toLowerCase() : '';
  if (!['jpg', 'jpeg', 'png'].includes(ext)) {
    throw new ApiError(422, 'INVALID_FILE_TYPE', 'Only JPG, JPEG, and PNG images are allowed.');
  }

  const bytes = new Uint8Array(await rawPhoto.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_PENDING_PHOTO_BYTES) {
    throw new ApiError(413, 'FILE_TOO_LARGE', 'Photo must be non-empty and at most 512 KB.');
  }
  const mime = detectJpgOrPng(bytes);
  const expectedMime = ext === 'png' ? 'image/png' : 'image/jpeg';
  if (mime !== expectedMime) {
    throw new ApiError(422, 'INVALID_IMAGE_CONTENT', 'Uploaded file is not a valid JPG/JPEG/PNG image.');
  }

  const dataUrl = `data:${mime};base64,${bytesToBase64(bytes)}`;
  const nowIso = nowUtcIso();
  const ins = await c.env.DB.prepare(
    `INSERT INTO pending_student_photos (catering_id, collection_link_id, roll_number, submitted_name, photo_data_url, original_filename, mime_type, file_size_bytes, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`
  )
    .bind(link.catering_id || 1, link.id, rawRoll, rawName, dataUrl, safeName.slice(0, 255), mime, bytes.length, nowIso)
    .run();

  return c.json({
    success: true,
    data: {
      id: Number(ins.meta.last_row_id),
      roll_number: rawRoll,
      submitted_name: rawName,
      class_name: link.class_name,
      status: 'PENDING',
      created_at: nowIso,
    },
    message: 'Photo submitted successfully and saved for Admin review.',
  });
});

publicPhotoRouter.get('/:token/registration-options', async (c) => {
  const link = await getActiveLinkOrThrow(c.env.DB, c.req.param('token'));
  const cateringId = link.catering_id || 1;
  const [depts, years, hostels] = await Promise.all([
    c.env.DB.prepare('SELECT id, name FROM departments WHERE catering_id = ? AND is_active = 1 ORDER BY name ASC')
      .bind(cateringId)
      .all<{ id: number; name: string }>(),
    c.env.DB.prepare('SELECT id, name FROM academic_years WHERE catering_id = ? AND is_active = 1 ORDER BY sort_order ASC, name ASC')
      .bind(cateringId)
      .all<{ id: number; name: string }>(),
    c.env.DB.prepare('SELECT id, name FROM hostels WHERE catering_id = ? AND is_active = 1 ORDER BY name ASC')
      .bind(cateringId)
      .all<{ id: number; name: string }>(),
  ]);
  const { exampleRoll, exampleEmail, emailDomain } = resolveLinkEmailDomain(link);
  return c.json({
    success: true,
    data: {
      is_active: true,
      example_roll_number: exampleRoll,
      example_email: exampleEmail,
      email_domain: emailDomain,
      departments: depts.results,
      years: years.results,
      hostels: hostels.results,
    },
    message: 'Registration options loaded.',
  });
});

publicPhotoRouter.post('/:token/register', async (c) => {
  const link = await getActiveLinkOrThrow(c.env.DB, c.req.param('token'));
  const form = await c.req.formData();

  const studentId = String(form.get('student_id') ?? '').trim().toUpperCase();
  const name = String(form.get('name') ?? '').trim().replace(/\s+/g, ' ');
  const email = String(form.get('email') ?? '').trim().toLowerCase();
  const department = String(form.get('department') ?? '').trim().replace(/\s+/g, ' ');
  const year = String(form.get('year') ?? '').trim().replace(/\s+/g, ' ');
  const rawFood = String(form.get('food_category') ?? '')
    .trim()
    .toUpperCase()
    .replace(/[-\s]+/g, '_');
  const foodCategory = rawFood === 'VEG' || rawFood === 'NON_VEG' ? rawFood : '';
  const hostelName = String(form.get('hostel_name') ?? '').trim().replace(/\s+/g, ' ');
  const rawPhoto = form.get('photo') as unknown as {
    name?: string;
    arrayBuffer?: () => Promise<ArrayBuffer>;
  } | null;

  if (!ROLL_NUMBER_RE.test(studentId)) {
    throw new ApiError(422, 'INVALID_STUDENT_ID', 'Please enter a valid Student ID.');
  }
  const exampleRoll = (link.example_roll_number || '717825F255').trim().toUpperCase();
  if (exampleRoll.length > 0) {
    if (studentId.length !== exampleRoll.length) {
      throw new ApiError(
        422,
        'INVALID_STUDENT_ID_LENGTH',
        `Student ID must be ${exampleRoll.length} characters matching format ${exampleRoll}.`
      );
    }
    for (let i = 0; i < exampleRoll.length; i++) {
      const exCh = exampleRoll[i];
      const ch = studentId[i];
      if (/[0-9]/.test(exCh) && !/[0-9]/.test(ch)) {
        throw new ApiError(
          422,
          'INVALID_STUDENT_ID_FORMAT',
          `Position ${i + 1} of Student ID must be a digit (0-9), matching format ${exampleRoll}.`
        );
      }
      if (/[A-Z]/.test(exCh) && !/[A-Z]/.test(ch)) {
        throw new ApiError(
          422,
          'INVALID_STUDENT_ID_FORMAT',
          `Position ${i + 1} of Student ID must be a letter (A-Z), matching format ${exampleRoll}.`
        );
      }
      if (!/[A-Z0-9]/.test(exCh) && ch !== exCh) {
        throw new ApiError(
          422,
          'INVALID_STUDENT_ID_FORMAT',
          `Position ${i + 1} of Student ID must be '${exCh}', matching format ${exampleRoll}.`
        );
      }
    }
  }
  if (name.length < 2 || name.length > 120) {
    throw new ApiError(422, 'INVALID_NAME', 'Student Name must be 2–120 characters.');
  }
  const { emailDomain } = resolveLinkEmailDomain(link);
  if (!EMAIL_FORMAT_RE.test(email) || !email.endsWith(emailDomain)) {
    throw new ApiError(422, 'INVALID_EMAIL', `College Email must be a valid ${emailDomain} address.`);
  }
  if (!foodCategory) {
    throw new ApiError(422, 'INVALID_FOOD_PREFERENCE', 'Food Preference must be Veg or Non-Veg.');
  }

  const cateringId = link.catering_id || 1;
  const [deptRow, yearRow, hostelRow] = await Promise.all([
    c.env.DB.prepare('SELECT id, name FROM departments WHERE catering_id = ? AND LOWER(name) = LOWER(?) AND is_active = 1')
      .bind(cateringId, department)
      .first<{ id: number; name: string }>(),
    c.env.DB.prepare('SELECT id, name FROM academic_years WHERE catering_id = ? AND LOWER(name) = LOWER(?) AND is_active = 1')
      .bind(cateringId, year)
      .first<{ id: number; name: string }>(),
    c.env.DB.prepare('SELECT id, name FROM hostels WHERE catering_id = ? AND LOWER(name) = LOWER(?) AND is_active = 1')
      .bind(cateringId, hostelName)
      .first<{ id: number; name: string }>(),
  ]);
  if (!deptRow) throw new ApiError(422, 'INVALID_DEPARTMENT', 'Please select an active Department.');
  if (!yearRow) throw new ApiError(422, 'INVALID_YEAR', 'Please select an active Academic Year.');
  if (!hostelRow) throw new ApiError(422, 'INVALID_HOSTEL', 'Please select an active Hostel Name.');

  if (!rawPhoto || typeof rawPhoto === 'string' || typeof rawPhoto.arrayBuffer !== 'function') {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Student Photo upload is required.');
  }
  const bytes = new Uint8Array(await rawPhoto.arrayBuffer());
  if (bytes.length === 0) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Student Photo upload is required.');
  }
  const safeName = (rawPhoto.name || 'photo.jpg').trim().slice(0, 255);
  const dotIdx = safeName.lastIndexOf('.');
  const ext = dotIdx > 0 ? safeName.slice(dotIdx + 1).toLowerCase() : '';
  if (!['jpg', 'jpeg', 'png'].includes(ext)) {
    throw new ApiError(422, 'INVALID_FILE_TYPE', 'Only JPG, JPEG, and PNG images are allowed.');
  }
  if (bytes.length > MAX_PENDING_PHOTO_BYTES) {
    throw new ApiError(413, 'FILE_TOO_LARGE', 'Photo must be at most 512 KB.');
  }
  const mime = detectJpgOrPng(bytes);
  const expectedMime = ext === 'png' ? 'image/png' : 'image/jpeg';
  if (mime !== expectedMime) {
    throw new ApiError(422, 'INVALID_IMAGE_CONTENT', 'Uploaded file is not a valid JPG/JPEG/PNG image.');
  }
  const dataUrl = `data:${mime};base64,${bytesToBase64(bytes)}`;
  const fileSize = bytes.length;

  const existingSid = await c.env.DB.prepare(
    'SELECT id FROM students WHERE catering_id = ? AND UPPER(student_id) = ? UNION SELECT id FROM users WHERE catering_id = ? AND LOWER(username) = ? LIMIT 1'
  )
    .bind(cateringId, studentId, cateringId, studentId.toLowerCase())
    .first<{ id: number }>();
  if (existingSid) {
    throw new ApiError(409, 'DUPLICATE_STUDENT_ID', `Student ID '${studentId}' is already registered.`);
  }

  const existingEmail = await c.env.DB.prepare(
    'SELECT id FROM users WHERE catering_id = ? AND LOWER(email) = ? UNION SELECT id FROM students WHERE catering_id = ? AND LOWER(email) = ? LIMIT 1'
  )
    .bind(cateringId, email, cateringId, email)
    .first<{ id: number }>();
  if (existingEmail) {
    throw new ApiError(409, 'DUPLICATE_EMAIL', `College Email '${email}' is already registered.`);
  }

  const pendingDup = await c.env.DB.prepare(
    `SELECT id FROM pending_student_registrations
     WHERE status = 'PENDING' AND (UPPER(student_id) = ? OR LOWER(email) = ?)
     LIMIT 1`
  )
    .bind(studentId, email)
    .first<{ id: number }>();
  if (pendingDup) {
    throw new ApiError(
      409,
      'DUPLICATE_PENDING_REGISTRATION',
      'A registration with this Student ID or College Email is already pending Admin approval.'
    );
  }

  const nowIso = nowUtcIso();
  const ins = await c.env.DB.prepare(
    `INSERT INTO pending_student_registrations
       (catering_id, collection_link_id, student_id, name, email, department, year, food_category, hostel_name, photo_data_url, original_filename, mime_type, file_size_bytes, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`
  )
    .bind(
      cateringId,
      link.id,
      studentId,
      name,
      email,
      deptRow.name,
      yearRow.name,
      foodCategory,
      hostelRow.name,
      dataUrl,
      safeName,
      mime,
      fileSize,
      nowIso
    )
    .run();

  return c.json({
    success: true,
    data: {
      id: Number(ins.meta.last_row_id),
      student_id: studentId,
      name,
      email,
      department: deptRow.name,
      year: yearRow.name,
      food_category: foodCategory,
      hostel_name: hostelRow.name,
      status: 'PENDING',
      created_at: nowIso,
    },
    message: 'Registration submitted successfully and is awaiting Admin approval.',
  });
});

export default publicPhotoRouter;
