import { Hono } from 'hono';
import { requireAuth } from '../middleware/auth';
import {
  MEAL_LABELS,
  generateMealQr,
  getStudentMealsDashboard,
  getStudentWeeklyMenu,
} from '../services/meal';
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

export default studentRouter;
