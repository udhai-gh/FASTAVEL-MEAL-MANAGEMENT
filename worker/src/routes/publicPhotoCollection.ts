import { Hono } from 'hono';
import { ApiError, type AppVariables, type Env } from '../types';
import { nowUtcIso } from '../utils/time';

const publicPhotoRouter = new Hono<{ Bindings: Env; Variables: AppVariables }>();

const ROLL_NUMBER_RE = /^[A-Za-z0-9_-]{2,40}$/;
const MAX_PENDING_PHOTO_BYTES = 512 * 1024;

interface LinkRow {
  id: number;
  token: string;
  class_name: string;
  is_active: number;
  expires_at: string | null;
  created_at: string;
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

  const student = await c.env.DB.prepare('SELECT id, student_id FROM students WHERE UPPER(student_id) = ?')
    .bind(rawRoll)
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
    `INSERT INTO pending_student_photos (collection_link_id, roll_number, submitted_name, photo_data_url, original_filename, mime_type, file_size_bytes, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`
  )
    .bind(link.id, rawRoll, rawName, dataUrl, safeName.slice(0, 255), mime, bytes.length, nowIso)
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

export default publicPhotoRouter;
