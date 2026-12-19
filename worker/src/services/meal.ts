import QRCode from 'qrcode';
import { ApiError, type FoodServerRow, type StudentRow } from '../types';
import {
  combineKolkataUtcIso,
  formatTime12h,
  formatTime24h,
  getKolkataDateAndTime,
  isoToKolkata12h,
  nowUtcIso,
} from '../utils/time';

export const MEAL_ORDER = ['BREAKFAST', 'LUNCH', 'SNACKS', 'DINNER'] as const;

export const MEAL_LABELS: Record<string, string> = {
  BREAKFAST: 'Breakfast',
  LUNCH: 'Lunch',
  SNACKS: 'Snacks',
  DINNER: 'Dinner',
};

export const WEEKDAY_NAMES: Array<[number, string]> = [
  [0, 'Monday'],
  [1, 'Tuesday'],
  [2, 'Wednesday'],
  [3, 'Thursday'],
  [4, 'Friday'],
  [5, 'Saturday'],
  [6, 'Sunday'],
];

const DEFAULT_MEAL_CONFIGS = [
  {
    meal_type: 'BREAKFAST',
    display_name: 'Breakfast',
    start_time: '07:30:00',
    end_time: '09:30:00',
    veg_menu: 'Idli, Sambar, Chutney, Pongal & Tea/Coffee',
    non_veg_menu: 'Idli, Sambar, Boiled Egg, Pongal & Tea/Coffee',
  },
  {
    meal_type: 'LUNCH',
    display_name: 'Lunch',
    start_time: '12:00:00',
    end_time: '14:30:00',
    veg_menu: 'Steamed Rice, Dal, Paneer Curry, Rasam, Curd & Poriyal',
    non_veg_menu: 'Steamed Rice, Chicken Curry, Boiled Egg, Rasam & Curd',
  },
  {
    meal_type: 'SNACKS',
    display_name: 'Snacks',
    start_time: '16:30:00',
    end_time: '17:30:00',
    veg_menu: 'Veg Puffs / Sundal & Masala Chai',
    non_veg_menu: 'Egg Puffs / Cutlet & Masala Chai',
  },
  {
    meal_type: 'DINNER',
    display_name: 'Dinner',
    start_time: '19:30:00',
    end_time: '21:30:00',
    veg_menu: 'Chapati, Veg Kurma, Fried Rice & Fruit',
    non_veg_menu: 'Chapati, Chicken Gravy, Egg Fried Rice & Fruit',
  },
];

export interface MealSessionRow {
  id: number;
  session_date: string;
  meal_type: string;
  start_time: string;
  end_time: string;
  is_enabled: number;
  veg_menu: string;
  non_veg_menu: string;
  created_at: string;
}

export interface MealTokenRow {
  id: number;
  student_id: number;
  meal_session_id: number;
  token_hash: string;
  status: string;
  expires_at: string;
  generated_at: string;
  used_at: string | null;
  used_by_server_id: number | null;
}

export interface WeeklyMenuRow {
  id: number;
  day_of_week: number;
  meal_type: string;
  regular_dish: string;
  veg_dish: string;
  non_veg_dish: string;
  veg_special_dish: string;
  non_veg_special_dish: string;
  special_dish: string;
  special_dish_available: number;
  is_published: number;
  published_at: string | null;
  updated_at: string;
}

function resolveRegularDish(cell: WeeklyMenuRow | undefined): string {
  if (!cell) return '';
  return (cell.regular_dish || cell.veg_dish || cell.non_veg_dish || '').trim();
}

export function resolveCategorySpecialDishes(cell: WeeklyMenuRow | undefined): {
  vegSpecialDish: string;
  nonVegSpecialDish: string;
} {
  if (!cell || cell.meal_type === 'SNACKS') return { vegSpecialDish: '', nonVegSpecialDish: '' };
  const vegSp = (cell.veg_special_dish || '').trim();
  const nonVegSp = (cell.non_veg_special_dish || '').trim();
  if (!vegSp && !nonVegSp && cell.special_dish_available === 1 && (cell.special_dish || '').trim()) {
    const legacy = cell.special_dish.trim();
    return { vegSpecialDish: legacy, nonVegSpecialDish: legacy };
  }
  return { vegSpecialDish: vegSp, nonVegSpecialDish: nonVegSp };
}

function resolveStudentSpecialDish(cell: WeeklyMenuRow | undefined, foodCategory: string): string {
  const { vegSpecialDish, nonVegSpecialDish } = resolveCategorySpecialDishes(cell);
  return foodCategory === 'NON_VEG' ? nonVegSpecialDish : vegSpecialDish;
}

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function qrToSvgDataUrl(rawToken: string): Promise<string> {
  const svg = await QRCode.toString(rawToken, {
    type: 'svg',
    margin: 4,
    errorCorrectionLevel: 'H',
    color: { dark: '#0f172a', light: '#ffffff' },
  });
  const encoded = btoa(unescape(encodeURIComponent(svg)));
  return `data:image/svg+xml;base64,${encoded}`;
}

function menuForCategory(session: MealSessionRow, foodCategory: string): string {
  if (foodCategory === 'NON_VEG') {
    return session.non_veg_menu || session.veg_menu || 'Standard Non-Veg Meal';
  }
  return session.veg_menu || 'Standard Veg Meal';
}

export async function ensureDefaultConfigs(db: D1Database, cateringId = 1): Promise<void> {
  const nowIso = nowUtcIso();
  for (const cfg of DEFAULT_MEAL_CONFIGS) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO meal_session_configs
         (catering_id, meal_type, display_name, start_time, end_time, is_enabled, veg_menu, non_veg_menu, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)`
      )
      .bind(
        cateringId,
        cfg.meal_type,
        cfg.display_name,
        cfg.start_time,
        cfg.end_time,
        cfg.veg_menu,
        cfg.non_veg_menu,
        nowIso
      )
      .run();
  }
}

export async function ensureSessionsForDate(
  db: D1Database,
  dateStr: string,
  cateringId = 1
): Promise<MealSessionRow[]> {
  await ensureDefaultConfigs(db, cateringId);
  const existing = await db
    .prepare('SELECT * FROM meal_sessions WHERE catering_id = ? AND session_date = ?')
    .bind(cateringId, dateStr)
    .all<MealSessionRow>();
  const existingTypes = new Set(existing.results.map((r) => r.meal_type));

  if (existingTypes.size < MEAL_ORDER.length) {
    const configs = await db
      .prepare('SELECT * FROM meal_session_configs WHERE catering_id = ?')
      .bind(cateringId)
      .all<{
        meal_type: string;
        start_time: string;
        end_time: string;
        is_enabled: number;
        veg_menu: string;
        non_veg_menu: string;
      }>();
    const nowIso = nowUtcIso();
    for (const cfg of configs.results) {
      if (!existingTypes.has(cfg.meal_type)) {
        await db
          .prepare(
            `INSERT OR IGNORE INTO meal_sessions
             (catering_id, session_date, meal_type, start_time, end_time, is_enabled, veg_menu, non_veg_menu, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            cateringId,
            dateStr,
            cfg.meal_type,
            cfg.start_time,
            cfg.end_time,
            cfg.is_enabled,
            cfg.veg_menu,
            cfg.non_veg_menu,
            nowIso
          )
          .run();
      }
    }
  }

  const all = await db
    .prepare('SELECT * FROM meal_sessions WHERE catering_id = ? AND session_date = ?')
    .bind(cateringId, dateStr)
    .all<MealSessionRow>();
  return all.results.sort(
    (a, b) =>
      MEAL_ORDER.indexOf(a.meal_type as (typeof MEAL_ORDER)[number]) -
      MEAL_ORDER.indexOf(b.meal_type as (typeof MEAL_ORDER)[number])
  );
}

export async function ensureWeeklyMenuEntries(db: D1Database, cateringId = 1): Promise<WeeklyMenuRow[]> {
  const nowIso = nowUtcIso();
  const existing = await db
    .prepare('SELECT day_of_week, meal_type FROM weekly_menu_entries WHERE catering_id = ?')
    .bind(cateringId)
    .all<{
      day_of_week: number;
      meal_type: string;
    }>();
  if (existing.results.length < 28) {
    const seen = new Set(existing.results.map((r) => `${r.day_of_week}:${r.meal_type}`));
    for (const [dayIdx] of WEEKDAY_NAMES) {
      for (const mealType of MEAL_ORDER) {
        if (!seen.has(`${dayIdx}:${mealType}`)) {
          await db
            .prepare(
              `INSERT OR IGNORE INTO weekly_menu_entries
               (catering_id, day_of_week, meal_type, veg_dish, non_veg_dish, is_published, updated_at)
               VALUES (?, ?, ?, '', '', 0, ?)`
            )
            .bind(cateringId, dayIdx, mealType, nowIso)
            .run();
        }
      }
    }
  }
  const rows = await db
    .prepare('SELECT * FROM weekly_menu_entries WHERE catering_id = ? ORDER BY day_of_week ASC')
    .bind(cateringId)
    .all<WeeklyMenuRow>();
  return rows.results;
}

export async function ensureStudentTransactionsForDate(
  db: D1Database,
  studentDbId: number,
  dateStr: string,
  cateringId = 1
): Promise<Map<number, { id: number; collection_status: string; collected_at: string | null }>> {
  const sessions = await ensureSessionsForDate(db, dateStr, cateringId);
  for (const s of sessions) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO meal_transactions (catering_id, student_id, meal_id, meal_type, meal_date, collection_status)
         VALUES (?, ?, ?, ?, ?, 'Not Received')`
      )
      .bind(cateringId, studentDbId, s.id, s.meal_type, dateStr)
      .run();
  }
  const txs = await db
    .prepare('SELECT id, meal_id, collection_status, collected_at FROM meal_transactions WHERE student_id = ? AND meal_date = ?')
    .bind(studentDbId, dateStr)
    .all<{ id: number; meal_id: number; collection_status: string; collected_at: string | null }>();
  const map = new Map<number, { id: number; collection_status: string; collected_at: string | null }>();
  for (const tx of txs.results) map.set(tx.meal_id, tx);
  return map;
}

export async function getStudentMealsDashboard(db: D1Database, student: StudentRow): Promise<Record<string, unknown>> {
  const cateringId = student.catering_id || 1;
  const { dateStr, timeStr, weekday, istIso } = getKolkataDateAndTime();
  const sessions = await ensureSessionsForDate(db, dateStr, cateringId);
  const txByMeal = await ensureStudentTransactionsForDate(db, student.id, dateStr, cateringId);

  const pubCheck = await db
    .prepare('SELECT id FROM weekly_menu_entries WHERE catering_id = ? AND is_published = 1 LIMIT 1')
    .bind(cateringId)
    .first<{ id: number }>();
  const hasPublishedTimetable = !!pubCheck;

  const todayWeekly = await db
    .prepare('SELECT * FROM weekly_menu_entries WHERE catering_id = ? AND day_of_week = ? AND is_published = 1')
    .bind(cateringId, weekday)
    .all<WeeklyMenuRow>();
  const weeklyByMeal = new Map<string, WeeklyMenuRow>(todayWeekly.results.map((w) => [w.meal_type, w]));

  const cards = [];
  for (const s of sessions) {
    const label = MEAL_LABELS[s.meal_type] || s.meal_type;
    const collection = await db
      .prepare('SELECT id, collected_at FROM meal_collections WHERE student_id = ? AND meal_session_id = ?')
      .bind(student.id, s.id)
      .first<{ id: number; collected_at: string }>();
    const tx = txByMeal.get(s.id);
    const isReceived = Boolean(collection || tx?.collection_status === 'Received');
    const collectedTs = collection?.collected_at || (isReceived ? tx?.collected_at : null) || null;

    let activeToken = isReceived
      ? null
      : await db
          .prepare("SELECT * FROM meal_tokens WHERE student_id = ? AND meal_session_id = ? AND status = 'ACTIVE'")
          .bind(student.id, s.id)
          .first<MealTokenRow>();

    const timingDisplay = `${formatTime12h(s.start_time)} – ${formatTime12h(s.end_time)}`;
    const expiresIso = combineKolkataUtcIso(dateStr, s.end_time);

    let isMealScheduled = true;
    let assignedMenu = menuForCategory(s, student.food_category);
    let specialDish = '';
    let specialDishAvailable = false;
    if (hasPublishedTimetable) {
      const cell = weeklyByMeal.get(s.meal_type);
      const rawDish = resolveRegularDish(cell);
      isMealScheduled = Boolean(rawDish);
      assignedMenu = rawDish || 'Not scheduled';
      specialDish = resolveStudentSpecialDish(cell, student.food_category);
      specialDishAvailable = Boolean(specialDish);
    }

    let availability: string;
    let collectionStatus: string;
    let canGenerate = false;
    let statusLabel: string;
    let nextText: string;

    if (isReceived) {
      availability = 'RECEIVED';
      collectionStatus = 'RECEIVED';
      statusLabel = 'Received';
      nextText = collectedTs ? `Collected at ${isoToKolkata12h(collectedTs)}` : 'Collected';
    } else if (s.is_enabled !== 1) {
      availability = 'DISABLED';
      collectionStatus = 'DISABLED';
      statusLabel = 'Disabled';
      nextText = 'Session currently disabled by Admin';
    } else if (!isMealScheduled) {
      availability = 'NOT_AVAILABLE';
      collectionStatus = 'NOT_SCHEDULED';
      statusLabel = 'Not Scheduled';
      nextText = 'Not scheduled for today';
    } else if (timeStr < s.start_time) {
      availability = 'NOT_AVAILABLE';
      collectionStatus = 'NOT_AVAILABLE';
      statusLabel = 'Not Available';
      nextText =
        s.meal_type === 'SNACKS'
          ? `Snacks QR Available at ${formatTime12h(s.start_time)}`
          : `Next available at ${formatTime12h(s.start_time)}`;
    } else if (timeStr >= s.start_time && timeStr <= s.end_time) {
      availability = 'AVAILABLE';
      collectionStatus = activeToken ? 'ACTIVE_QR' : 'PENDING';
      const snacksQrEligible = s.meal_type === 'SNACKS' && isMealScheduled;
      canGenerate = student.is_active === 1 && (specialDishAvailable || snacksQrEligible);
      statusLabel = 'Available';
      nextText = `Open until ${formatTime12h(s.end_time)}`;
    } else if (s.meal_type !== 'SNACKS' && !specialDishAvailable) {
      availability = 'NOT_AVAILABLE';
      collectionStatus = 'NOT_AVAILABLE';
      activeToken = null;
      statusLabel = 'Regular Menu';
      nextText = `Regular menu only • Next tomorrow at ${formatTime12h(s.start_time)}`;
    } else {
      availability = 'EXPIRED';
      collectionStatus = 'EXPIRED';
      activeToken = null;
      statusLabel = 'Expired';
      nextText =
        s.meal_type === 'SNACKS'
          ? 'Snacks QR Expired'
          : `Expired • Next available tomorrow at ${formatTime12h(s.start_time)}`;
    }

    cards.push({
      meal_type: s.meal_type,
      meal_label: label,
      session_id: s.id,
      session_date: s.session_date,
      start_time: formatTime24h(s.start_time),
      end_time: formatTime24h(s.end_time),
      timing_display: timingDisplay,
      is_enabled: s.is_enabled === 1,
      veg_menu: s.veg_menu,
      non_veg_menu: s.non_veg_menu,
      assigned_menu: assignedMenu,
      special_dish: specialDish,
      special_dish_available: specialDishAvailable,
      availability,
      collection_status: collectionStatus,
      can_generate_qr: canGenerate,
      status_label: statusLabel,
      next_available_text: nextText,
      collected_at: collectedTs,
      session_expires_at: expiresIso,
      active_token: activeToken
        ? {
            token_id: activeToken.id,
            expires_at: activeToken.expires_at,
            generated_at: activeToken.generated_at,
          }
        : null,
    });
  }

  return {
    student_id: student.student_id,
    date: dateStr,
    server_time_ist: istIso,
    timezone: 'Asia/Kolkata',
    meals: cards,
  };
}

export async function generateMealQr(
  db: D1Database,
  student: StudentRow,
  rawMealType: string,
  userId: number,
  ip: string | null
): Promise<Record<string, unknown>> {
  const mealType = rawMealType.toUpperCase().trim();
  if (!MEAL_ORDER.includes(mealType as (typeof MEAL_ORDER)[number])) {
    throw new ApiError(400, 'INVALID_MEAL_TYPE', 'Invalid meal type specified.');
  }
  const mealLabel = MEAL_LABELS[mealType];
  if (student.is_active !== 1) {
    throw new ApiError(403, 'STUDENT_INACTIVE', 'Student account is inactive.');
  }

  const cateringId = student.catering_id || 1;
  const { dateStr, timeStr, weekday } = getKolkataDateAndTime();
  const sessions = await ensureSessionsForDate(db, dateStr, cateringId);
  const session = sessions.find((s) => s.meal_type === mealType);

  if (!session || session.is_enabled !== 1) {
    throw new ApiError(400, 'SESSION_DISABLED', `${mealLabel} session is currently disabled.`);
  }

  const cell = await db
    .prepare('SELECT * FROM weekly_menu_entries WHERE catering_id = ? AND day_of_week = ? AND meal_type = ? AND is_published = 1')
    .bind(cateringId, weekday, mealType)
    .first<WeeklyMenuRow>();
  let specialDishName = '';
  if (mealType === 'SNACKS') {
    specialDishName = resolveRegularDish(cell ?? undefined);
    if (!cell || !specialDishName) {
      throw new ApiError(400, 'MEAL_NOT_SCHEDULED', 'Snacks is not scheduled for today.');
    }
  } else {
    specialDishName = resolveStudentSpecialDish(cell ?? undefined, student.food_category);
    if (!cell || !specialDishName) {
      throw new ApiError(
        400,
        'SPECIAL_DISH_NOT_AVAILABLE',
        `No Special Dish available for your food preference in ${mealLabel}. Regular dishes do not generate QR tokens.`
      );
    }
  }

  const existingCol = await db
    .prepare('SELECT id FROM meal_collections WHERE student_id = ? AND meal_session_id = ?')
    .bind(student.id, session.id)
    .first<{ id: number }>();
  if (existingCol) {
    throw new ApiError(409, 'MEAL_ALREADY_RECEIVED', `${mealLabel} Already Received. Duplicate Collection Not Allowed.`);
  }

  if (timeStr < session.start_time) {
    throw new ApiError(
      400,
      'SESSION_NOT_STARTED',
      `${mealLabel} is not available yet. Next available at ${formatTime12h(session.start_time)}.`
    );
  }
  if (timeStr > session.end_time) {
    throw new ApiError(
      410,
      'SESSION_EXPIRED',
      `${mealLabel} timing ended at ${formatTime12h(session.end_time)}. QR code has expired.`
    );
  }

  // Revoke any prior ACTIVE token for this student + session
  await db
    .prepare("UPDATE meal_tokens SET status = 'REVOKED' WHERE student_id = ? AND meal_session_id = ? AND status = 'ACTIVE'")
    .bind(student.id, session.id)
    .run();

  const rawToken = `FST-${crypto.randomUUID().replace(/-/g, '')}`;
  const tokenHash = await sha256Hex(rawToken);
  const expiresAt = combineKolkataUtcIso(dateStr, session.end_time);
  const nowIso = nowUtcIso();

  const insertRes = await db
    .prepare(
      `INSERT INTO meal_tokens (catering_id, student_id, meal_session_id, token_hash, raw_token, special_dish_name, status, expires_at, generated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)`
    )
    .bind(cateringId, student.id, session.id, tokenHash, rawToken, specialDishName, expiresAt, nowIso)
    .run();
  const tokenId = Number(insertRes.meta.last_row_id);

  await db
    .prepare(
      `INSERT INTO audit_logs (user_id, catering_id, action, entity_type, entity_id, ip_address, metadata_json, created_at)
       VALUES (?, ?, 'MEAL_QR_GENERATED', 'MealToken', ?, ?, ?, ?)`
    )
    .bind(userId, cateringId, String(tokenId), ip, JSON.stringify({ meal_type: mealType, student_id: student.student_id }), nowIso)
    .run();

  return {
    token_id: tokenId,
    raw_token: rawToken,
    qr_image: await qrToSvgDataUrl(rawToken),
    meal_type: mealType,
    meal_label: mealLabel,
    food_category: student.food_category,
    profile_photo_url: student.profile_photo_url ?? null,
    session_date: dateStr,
    timing_display: `${formatTime12h(session.start_time)} – ${formatTime12h(session.end_time)}`,
    expires_at: expiresAt,
    generated_at: nowIso,
  };
}

async function logRejected(
  db: D1Database,
  params: {
    code: string;
    message: string;
    tokenId?: number | null;
    studentId?: number | null;
    serverId: number;
    mealType?: string | null;
    cateringId?: number | null;
    userId: number;
    ip: string | null;
    prefix: string;
  }
): Promise<never> {
  const nowIso = nowUtcIso();
  await db
    .prepare(
      `INSERT INTO rejected_scan_attempts (catering_id, token_id, student_id, server_id, meal_type, reason, detail, ip_address, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      params.cateringId ?? null,
      params.tokenId ?? null,
      params.studentId ?? null,
      params.serverId,
      params.mealType ?? null,
      params.code,
      params.message,
      params.ip,
      nowIso
    )
    .run();

  await db
    .prepare(
      `INSERT INTO audit_logs (user_id, catering_id, action, ip_address, metadata_json, created_at)
       VALUES (?, ?, 'QR_SCAN_REJECTED', ?, ?, ?)`
    )
    .bind(params.userId, params.cateringId ?? null, params.ip, JSON.stringify({ code: params.code, prefix: params.prefix }), nowIso)
    .run();

  const statusMap: Record<string, number> = {
    INVALID_TOKEN: 404,
    CATERING_MISMATCH: 403,
    STUDENT_INACTIVE: 403,
    MEAL_ALREADY_RECEIVED: 409,
    TOKEN_REVOKED: 400,
    QR_EXPIRED: 410,
    INVALID_MEAL_SESSION: 400,
    INVALID_FOOD_CATEGORY: 400,
  };
  throw new ApiError(statusMap[params.code] ?? 400, params.code, params.message);
}

async function validateTokenForServing(
  db: D1Database,
  token: MealTokenRow | null,
  server: FoodServerRow,
  userId: number,
  ip: string | null,
  prefix: string
): Promise<{ token: MealTokenRow; student: StudentRow; session: MealSessionRow }> {
  if (!token) {
    return logRejected(db, {
      code: 'INVALID_TOKEN',
      message: 'Invalid QR Code. Token does not exist.',
      serverId: server.id,
      userId,
      ip,
      prefix,
    });
  }

  const student = await db.prepare('SELECT * FROM students WHERE id = ?').bind(token.student_id).first<StudentRow>();
  const session = await db
    .prepare('SELECT * FROM meal_sessions WHERE id = ?')
    .bind(token.meal_session_id)
    .first<MealSessionRow>();

  const userActiveRow = student
    ? await db.prepare('SELECT is_active FROM users WHERE id = ?').bind(student.user_id).first<{ is_active: number }>()
    : null;

  if (!student || student.is_active !== 1 || userActiveRow?.is_active !== 1) {
    return logRejected(db, {
      code: 'STUDENT_INACTIVE',
      message: 'Student account is inactive or suspended.',
      tokenId: token.id,
      studentId: token.student_id,
      serverId: server.id,
      cateringId: server.catering_id,
      mealType: session?.meal_type ?? null,
      userId,
      ip,
      prefix,
    });
  }

  if (student.catering_id !== server.catering_id || (session && (session as unknown as { catering_id?: number }).catering_id !== server.catering_id)) {
    return logRejected(db, {
      code: 'CATERING_MISMATCH',
      message: 'Access denied. This QR token belongs to a different Catering company.',
      tokenId: token.id,
      studentId: student.id,
      serverId: server.id,
      cateringId: server.catering_id,
      mealType: session?.meal_type ?? null,
      userId,
      ip,
      prefix,
    });
  }

  if (!session) {
    return logRejected(db, {
      code: 'INVALID_MEAL_SESSION',
      message: 'Invalid Meal Token. This QR Code Is Not Valid For The Current Meal.',
      tokenId: token.id,
      studentId: student.id,
      serverId: server.id,
      userId,
      ip,
      prefix,
    });
  }

  const existingCol = await db
    .prepare('SELECT id FROM meal_collections WHERE student_id = ? AND meal_session_id = ?')
    .bind(student.id, session.id)
    .first<{ id: number }>();
  const existingTx = await db
    .prepare('SELECT collection_status FROM meal_transactions WHERE student_id = ? AND meal_id = ? AND meal_date = ?')
    .bind(student.id, session.id, session.session_date)
    .first<{ collection_status: string }>();

  if (token.status === 'USED' || existingCol || existingTx?.collection_status === 'Received') {
    return logRejected(db, {
      code: 'MEAL_ALREADY_RECEIVED',
      message: 'Meal Already Received. Duplicate Collection Not Allowed.',
      tokenId: token.id,
      studentId: student.id,
      serverId: server.id,
      mealType: session.meal_type,
      userId,
      ip,
      prefix,
    });
  }

  if (token.status === 'REVOKED') {
    return logRejected(db, {
      code: 'TOKEN_REVOKED',
      message: 'This QR code was replaced by a newer QR code. Please scan the latest QR.',
      tokenId: token.id,
      studentId: student.id,
      serverId: server.id,
      mealType: session.meal_type,
      userId,
      ip,
      prefix,
    });
  }

  const { dateStr, timeStr } = getKolkataDateAndTime();
  const nowIso = nowUtcIso();
  if (session.session_date !== dateStr || token.status === 'EXPIRED' || token.expires_at < nowIso || timeStr > session.end_time) {
    if (token.status === 'ACTIVE') {
      await db.prepare("UPDATE meal_tokens SET status = 'EXPIRED' WHERE id = ?").bind(token.id).run();
    }
    return logRejected(db, {
      code: 'QR_EXPIRED',
      message: 'This QR Code has expired',
      tokenId: token.id,
      studentId: student.id,
      serverId: server.id,
      mealType: session.meal_type,
      userId,
      ip,
      prefix,
    });
  }

  if (session.is_enabled !== 1 || timeStr < session.start_time || timeStr > session.end_time) {
    return logRejected(db, {
      code: 'INVALID_MEAL_SESSION',
      message: 'Invalid Meal Token. This QR Code Is Not Valid For The Current Meal.',
      tokenId: token.id,
      studentId: student.id,
      serverId: server.id,
      mealType: session.meal_type,
      userId,
      ip,
      prefix,
    });
  }

  if (student.food_category !== 'VEG' && student.food_category !== 'NON_VEG') {
    return logRejected(db, {
      code: 'INVALID_FOOD_CATEGORY',
      message: 'Student food category is not configured.',
      tokenId: token.id,
      studentId: student.id,
      serverId: server.id,
      mealType: session.meal_type,
      userId,
      ip,
      prefix,
    });
  }

  return { token, student, session };
}

export async function verifyQr(
  db: D1Database,
  rawToken: string,
  server: FoodServerRow,
  userId: number,
  ip: string | null
): Promise<Record<string, unknown>> {
  const clean = rawToken.trim();
  const tokenHash = await sha256Hex(clean);
  const token = await db.prepare('SELECT * FROM meal_tokens WHERE token_hash = ?').bind(tokenHash).first<MealTokenRow>();
  const validated = await validateTokenForServing(db, token, server, userId, ip, clean.slice(0, 12));

  const mealLabel = MEAL_LABELS[validated.session.meal_type] || validated.session.meal_type;
  await db
    .prepare(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, ip_address, metadata_json, created_at)
       VALUES (?, 'QR_VERIFIED', 'MealToken', ?, ?, ?, ?)`
    )
    .bind(
      userId,
      String(validated.token.id),
      ip,
      JSON.stringify({ student_id: validated.student.student_id, meal_type: validated.session.meal_type }),
      nowUtcIso()
    )
    .run();

  return {
    token_id: validated.token.id,
    student_id: validated.student.student_id,
    student_name: validated.student.name,
    department: validated.student.department,
    hostel_name: validated.student.hostel_name,
    food_category: validated.student.food_category,
    profile_photo_url: validated.student.profile_photo_url ?? null,
    meal_type: validated.session.meal_type,
    meal_label: mealLabel,
    timing_display: `${formatTime12h(validated.session.start_time)} – ${formatTime12h(validated.session.end_time)}`,
    menu_item: menuForCategory(validated.session, validated.student.food_category),
    session_date: validated.session.session_date,
    token_status: validated.token.status,
  };
}

export async function approveQr(
  db: D1Database,
  tokenId: number,
  server: FoodServerRow,
  userId: number,
  ip: string | null
): Promise<Record<string, unknown>> {
  const token = await db.prepare('SELECT * FROM meal_tokens WHERE id = ?').bind(tokenId).first<MealTokenRow>();
  const { student, session } = await validateTokenForServing(db, token, server, userId, ip, `id:${tokenId}`);

  const mealLabel = MEAL_LABELS[session.meal_type] || session.meal_type;
  const nowIso = nowUtcIso();
  await ensureStudentTransactionsForDate(db, student.id, session.session_date, server.catering_id);

  try {
    // Atomic conditional token claim first
    const tokRes = await db
      .prepare("UPDATE meal_tokens SET status = 'USED', used_at = ?, used_by_server_id = ? WHERE id = ? AND status = 'ACTIVE'")
      .bind(nowIso, server.id, token!.id)
      .run();

    if ((tokRes.meta.changes ?? 0) !== 1) {
      throw new Error('CONCURRENT_OR_DUPLICATE');
    }

    // Batch student-specific transaction update + collection insert (enforced by uq_student_meal_session)
    await db.batch([
      db
        .prepare(
          `UPDATE meal_transactions
           SET collection_status = 'Received', collected_at = ?, server_id = ?
           WHERE student_id = ? AND meal_id = ? AND meal_date = ? AND collection_status = 'Not Received'`
        )
        .bind(nowIso, server.id, student.id, session.id, session.session_date),
      db
        .prepare(
          `INSERT INTO meal_collections (catering_id, student_id, meal_session_id, meal_type, food_category, token_id, server_id, collected_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(server.catering_id, student.id, session.id, session.meal_type, student.food_category, token!.id, server.id, nowIso),
    ]);
  } catch {
    return logRejected(db, {
      code: 'MEAL_ALREADY_RECEIVED',
      message: 'Meal Already Received. Duplicate Collection Not Allowed.',
      tokenId: token!.id,
      studentId: student.id,
      serverId: server.id,
      mealType: session.meal_type,
      userId,
      ip,
      prefix: `id:${tokenId}`,
    });
  }

  const collection = await db
    .prepare('SELECT id, collected_at FROM meal_collections WHERE token_id = ?')
    .bind(token!.id)
    .first<{ id: number; collected_at: string }>();

  await db
    .prepare(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, ip_address, metadata_json, created_at)
       VALUES (?, 'MEAL_APPROVED', 'MealCollection', ?, ?, ?, ?)`
    )
    .bind(
      userId,
      String(collection?.id ?? ''),
      ip,
      JSON.stringify({
        student_id: student.student_id,
        meal_type: session.meal_type,
        food_category: student.food_category,
        server_code: server.server_code,
      }),
      nowIso
    )
    .run();

  return {
    collection_id: collection?.id ?? null,
    student_id: student.student_id,
    student_name: student.name,
    department: student.department,
    hostel_name: student.hostel_name,
    food_category: student.food_category,
    profile_photo_url: student.profile_photo_url ?? null,
    meal_type: session.meal_type,
    meal_label: mealLabel,
    menu_item: menuForCategory(session, student.food_category),
    collected_at: collection?.collected_at ?? nowIso,
    server_name: server.name,
    message: `${mealLabel} Received Successfully`,
  };
}

export async function getAdminWeeklyTimetable(db: D1Database, cateringId = 1): Promise<Record<string, unknown>> {
  const entries = await ensureWeeklyMenuEntries(db, cateringId);
  const byKey = new Map<string, WeeklyMenuRow>(entries.map((e) => [`${e.day_of_week}:${e.meal_type}`, e]));
  const anyPublished = entries.some((e) => e.is_published === 1);
  const latestPub = entries
    .map((e) => e.published_at)
    .filter((p): p is string => Boolean(p))
    .sort()
    .pop() ?? null;

  const days = WEEKDAY_NAMES.map(([dayIdx, dayName]) => {
    const meals: Record<string, unknown> = {};
    for (const mealType of MEAL_ORDER) {
      const cell = byKey.get(`${dayIdx}:${mealType}`);
      const regDish = resolveRegularDish(cell);
      const { vegSpecialDish, nonVegSpecialDish } = resolveCategorySpecialDishes(cell);
      meals[mealType] = {
        day_of_week: dayIdx,
        meal_type: mealType,
        meal_label: MEAL_LABELS[mealType],
        regular_dish: regDish,
        veg_dish: regDish || cell?.veg_dish || '',
        non_veg_dish: regDish || cell?.non_veg_dish || '',
        veg_special_dish: vegSpecialDish,
        non_veg_special_dish: nonVegSpecialDish,
        special_dish: vegSpecialDish || nonVegSpecialDish,
        special_dish_available: Boolean(vegSpecialDish || nonVegSpecialDish),
        is_published: cell?.is_published === 1,
      };
    }
    return { day_of_week: dayIdx, day_name: dayName, meals };
  });

  return { is_published: anyPublished, published_at: latestPub, days };
}

export async function saveWeeklyTimetable(
  db: D1Database,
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
  }>,
  publish: boolean,
  adminUserId: number,
  cateringId = 1
): Promise<Record<string, unknown>> {
  await ensureWeeklyMenuEntries(db, cateringId);
  const nowIso = nowUtcIso();

  for (const item of entries) {
    const regDish = (item.regular_dish || item.veg_dish || item.non_veg_dish || '').trim();
    let vegSp = '';
    let nonVegSp = '';
    if (item.meal_type !== 'SNACKS') {
      vegSp = (item.veg_special_dish || '').trim();
      nonVegSp = (item.non_veg_special_dish || '').trim();
      const legacySp = (item.special_dish || '').trim();
      if (!vegSp && !nonVegSp && item.special_dish_available && legacySp) {
        vegSp = legacySp;
        nonVegSp = legacySp;
      }
    }
    const spSummary = vegSp || nonVegSp;
    const spAvail = spSummary ? 1 : 0;
    await db
      .prepare(
        `UPDATE weekly_menu_entries
         SET regular_dish = ?, veg_dish = ?, non_veg_dish = ?,
             veg_special_dish = ?, non_veg_special_dish = ?,
             special_dish = ?, special_dish_available = ?, updated_at = ?
         WHERE catering_id = ? AND day_of_week = ? AND meal_type = ?`
      )
      .bind(regDish, regDish, regDish, vegSp, nonVegSp, spSummary, spAvail, nowIso, cateringId, item.day_of_week, item.meal_type)
      .run();
  }

  if (publish) {
    await db
      .prepare('UPDATE weekly_menu_entries SET is_published = 1, published_at = ? WHERE catering_id = ?')
      .bind(nowIso, cateringId)
      .run();

    const { dateStr, weekday } = getKolkataDateAndTime();
    const todaySessions = await ensureSessionsForDate(db, dateStr, cateringId);
    const todayCells = await db
      .prepare('SELECT * FROM weekly_menu_entries WHERE catering_id = ? AND day_of_week = ?')
      .bind(cateringId, weekday)
      .all<WeeklyMenuRow>();
    const cellMap = new Map(todayCells.results.map((c) => [c.meal_type, c]));

    for (const s of todaySessions) {
      const c = cellMap.get(s.meal_type);
      if (c) {
        await db
          .prepare('UPDATE meal_sessions SET veg_menu = ?, non_veg_menu = ? WHERE id = ?')
          .bind(c.veg_dish, c.non_veg_dish, s.id)
          .run();
      }
    }
  }

  const tokenSummary = {
    generated_count: 0,
    veg_generated_count: 0,
    non_veg_generated_count: 0,
    revoked_count: 0,
    preserved_used_count: 0,
    skipped_count: 0,
  };

  if (publish) {
    for (const item of entries) {
      const mealDate = (item.meal_date || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(mealDate)) continue;
      const savedCell = await db
        .prepare('SELECT * FROM weekly_menu_entries WHERE catering_id = ? AND day_of_week = ? AND meal_type = ?')
        .bind(cateringId, item.day_of_week, item.meal_type)
        .first<WeeklyMenuRow>();
      let vegSpecialDish = '';
      let nonVegSpecialDish = '';
      if (item.meal_type === 'SNACKS') {
        const snackReg = resolveRegularDish(savedCell ?? undefined);
        vegSpecialDish = snackReg;
        nonVegSpecialDish = snackReg;
      } else {
        const resolved = resolveCategorySpecialDishes(savedCell ?? undefined);
        vegSpecialDish = resolved.vegSpecialDish;
        nonVegSpecialDish = resolved.nonVegSpecialDish;
      }
      const res = await syncSpecialDishTokensForDateMeal(
        db,
        mealDate,
        item.meal_type,
        vegSpecialDish,
        nonVegSpecialDish,
        adminUserId,
        cateringId
      );
      tokenSummary.generated_count += res.generated_count;
      tokenSummary.veg_generated_count += res.veg_generated_count;
      tokenSummary.non_veg_generated_count += res.non_veg_generated_count;
      tokenSummary.revoked_count += res.revoked_count;
      tokenSummary.preserved_used_count += res.preserved_used_count;
      tokenSummary.skipped_count += res.skipped_count;
    }
  }

  await db
    .prepare(
      `INSERT INTO audit_logs (user_id, catering_id, action, entity_type, entity_id, metadata_json, created_at)
       VALUES (?, ?, ?, 'WeeklyMenuEntry', 'weekly', ?, ?)`
    )
    .bind(
      adminUserId,
      cateringId,
      publish ? 'WEEKLY_TIMETABLE_PUBLISHED' : 'WEEKLY_TIMETABLE_SAVED',
      JSON.stringify({ published: publish, updated_cells: entries.length, token_summary: tokenSummary }),
      nowIso
    )
    .run();

  const timetable = await getAdminWeeklyTimetable(db, cateringId);
  return { ...timetable, token_summary: tokenSummary };
}

async function syncSpecialDishTokensForDateMeal(
  db: D1Database,
  mealDate: string,
  rawMealType: string,
  vegSp: string,
  nonVegSp: string,
  adminUserId: number,
  cateringId = 1
): Promise<{
  generated_count: number;
  veg_generated_count: number;
  non_veg_generated_count: number;
  revoked_count: number;
  preserved_used_count: number;
  skipped_count: number;
}> {
  const mt = rawMealType.toUpperCase().trim();
  const vegDish = vegSp.trim();
  const nonVegDish = nonVegSp.trim();

  const sessions = await ensureSessionsForDate(db, mealDate, cateringId);
  const session = sessions.find((s) => s.meal_type === mt);
  if (!session) {
    return {
      generated_count: 0,
      veg_generated_count: 0,
      non_veg_generated_count: 0,
      revoked_count: 0,
      preserved_used_count: 0,
      skipped_count: 0,
    };
  }

  const activeStudents = await db
    .prepare("SELECT id, food_category FROM students WHERE catering_id = ? AND is_active = 1 AND account_status = 'ACTIVE'")
    .bind(cateringId)
    .all<{ id: number; food_category: string }>();
  const studentMap = new Map(activeStudents.results.map((s) => [s.id, s]));

  const existingTokens = await db
    .prepare(
      "SELECT id, student_id, special_dish_name, status FROM meal_tokens WHERE meal_session_id = ? AND status IN ('ACTIVE', 'USED')"
    )
    .bind(session.id)
    .all<{ id: number; student_id: number; special_dish_name: string; status: string }>();

  const existingCols = await db
    .prepare('SELECT student_id FROM meal_collections WHERE meal_session_id = ?')
    .bind(session.id)
    .all<{ student_id: number }>();

  const usedStudentIds = new Set(existingCols.results.map((c) => c.student_id));
  const activeTokensByStudent = new Map<number, Array<{ id: number; special_dish_name: string }>>();
  let revokedCount = 0;
  let preservedUsedCount = 0;
  let skippedCount = 0;
  let generatedCount = 0;
  let vegGeneratedCount = 0;
  let nonVegGeneratedCount = 0;

  for (const tok of existingTokens.results) {
    if (tok.status === 'USED') {
      usedStudentIds.add(tok.student_id);
      preservedUsedCount++;
    } else if (tok.status === 'ACTIVE') {
      const list = activeTokensByStudent.get(tok.student_id) || [];
      list.push({ id: tok.id, special_dish_name: tok.special_dish_name });
      activeTokensByStudent.set(tok.student_id, list);
    }
  }

  for (const [studentId, toks] of activeTokensByStudent.entries()) {
    const st = studentMap.get(studentId);
    const targetSpecial = st ? (st.food_category === 'NON_VEG' ? nonVegDish : vegDish) : '';
    for (const tok of toks) {
      if (!targetSpecial || tok.special_dish_name !== targetSpecial) {
        await db.prepare("UPDATE meal_tokens SET status = 'REVOKED' WHERE id = ?").bind(tok.id).run();
        revokedCount++;
      }
    }
  }

  const expiresAt = combineKolkataUtcIso(mealDate, session.end_time);
  const nowIso = nowUtcIso();

  for (const st of activeStudents.results) {
    const targetSpecial = st.food_category === 'NON_VEG' ? nonVegDish : vegDish;
    if (!targetSpecial) continue;

    await db
      .prepare(
        `INSERT OR IGNORE INTO meal_transactions (catering_id, student_id, meal_id, meal_type, meal_date, collection_status)
         VALUES (?, ?, ?, ?, ?, 'Not Received')`
      )
      .bind(cateringId, st.id, session.id, mt, mealDate)
      .run();

    if (usedStudentIds.has(st.id)) {
      skippedCount++;
      continue;
    }

    const alreadyMatching = (activeTokensByStudent.get(st.id) || []).some(
      (t) => t.special_dish_name === targetSpecial
    );
    if (alreadyMatching) {
      skippedCount++;
      continue;
    }

    const rawToken = `FST-${crypto.randomUUID().replace(/-/g, '')}`;
    const tokenHash = await sha256Hex(rawToken);
    await db
      .prepare(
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

  if (generatedCount > 0 || revokedCount > 0) {
    await db
      .prepare(
        `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, metadata_json, created_at)
         VALUES (?, 'ADMIN_TOKENS_AUTO_SYNCED', 'MealSession', ?, ?, ?)`
      )
      .bind(
        adminUserId,
        String(session.id),
        JSON.stringify({
          meal_date: mealDate,
          meal_type: mt,
          veg_special_dish: vegDish,
          non_veg_special_dish: nonVegDish,
          generated_count: generatedCount,
          revoked_count: revokedCount,
          preserved_used_count: preservedUsedCount,
          skipped_count: skippedCount,
        }),
        nowIso
      )
      .run();
  }

  return {
    generated_count: generatedCount,
    veg_generated_count: vegGeneratedCount,
    non_veg_generated_count: nonVegGeneratedCount,
    revoked_count: revokedCount,
    preserved_used_count: preservedUsedCount,
    skipped_count: skippedCount,
  };
}

export async function getStudentWeeklyMenu(db: D1Database, student: StudentRow): Promise<Record<string, unknown>> {
  const entries = await ensureWeeklyMenuEntries(db, student.catering_id || 1);
  const byKey = new Map<string, WeeklyMenuRow>(entries.map((e) => [`${e.day_of_week}:${e.meal_type}`, e]));
  const anyPublished = entries.some((e) => e.is_published === 1);
  const latestPub = entries
    .filter((e) => e.is_published === 1 && e.published_at)
    .map((e) => e.published_at as string)
    .sort()
    .pop() ?? null;
  const { weekday } = getKolkataDateAndTime();
  const isNonVeg = student.food_category === 'NON_VEG';

  const days = WEEKDAY_NAMES.map(([dayIdx, dayName]) => {
    const meals: Record<string, unknown> = {};
    for (const mealType of MEAL_ORDER) {
      const cell = byKey.get(`${dayIdx}:${mealType}`);
      const isPub = cell && cell.is_published === 1;
      const raw = isPub ? resolveRegularDish(cell) : '';
      const sp = isPub ? resolveStudentSpecialDish(cell, student.food_category) : '';
      const spAvail = Boolean(sp);
      meals[mealType] = {
        meal_type: mealType,
        meal_label: MEAL_LABELS[mealType],
        dish: raw || 'Not scheduled',
        regular_dish: raw,
        is_scheduled: Boolean(raw),
        special_dish: sp,
        special_dish_available: spAvail,
      };
    }
    return { day_of_week: dayIdx, day_name: dayName, is_today: dayIdx === weekday, meals };
  });

  return {
    food_category: student.food_category,
    is_published: anyPublished,
    published_at: latestPub,
    today_day_of_week: weekday,
    days,
  };
}
