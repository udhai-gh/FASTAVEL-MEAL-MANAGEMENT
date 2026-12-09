import { Hono } from 'hono';
import { requireAuth } from '../middleware/auth';
import {
  MEAL_LABELS,
  generateMealQr,
  getStudentMealsDashboard,
  getStudentWeeklyMenu,
  qrToSvgDataUrl,
} from '../services/meal';
import { formatTime12h } from '../utils/time';
import { ApiError, type AppVariables, type Env, type StudentRow } from '../types';

const studentRouter = new Hono<{ Bindings: Env; Variables: AppVariables }>();

studentRouter.use('*', requireAuth('STUDENT'));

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
    data: {
      id: student.id,
      student_id: student.student_id,
      email: student.email,
      name: student.name,
      department: student.department,
      hostel_name: student.hostel_name,
      food_category: student.food_category,
      first_login_completed: student.first_login_completed === 1,
      account_status: student.account_status,
      is_active: student.is_active === 1,
    },
    message: 'Student profile retrieved.',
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
    'SELECT id, meal_date, meal_type, veg_dish, non_veg_dish, description FROM date_meal_menus ORDER BY meal_date ASC, meal_type ASC'
  ).all<{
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

  const tokens = await Promise.all(
    rows.results.map(async (r) => ({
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

export default studentRouter;
