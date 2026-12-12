export type UserRole = 'SUPER_ADMIN' | 'STUDENT' | 'FOOD_SERVER' | 'ADMIN';

export interface Env {
  DB: D1Database;
  APP_ENV: string;
  APP_NAME: string;
  TIMEZONE: string;
  CORS_ORIGINS: string;
  ACCESS_TOKEN_EXPIRE_MINUTES?: string;
  REFRESH_TOKEN_EXPIRE_DAYS?: string;
  OTP_EXPIRY_MINUTES?: string;
  OTP_MAX_ATTEMPTS?: string;
  OTP_RESEND_COOLDOWN_SECONDS?: string;
  JWT_SECRET?: string;
  JWT_REFRESH_SECRET?: string;
  EMAIL_PROVIDER?: string;
  EMAIL_API_KEY?: string;
  EMAIL_FROM?: string;
  EMAIL_FROM_NAME?: string;
}

export interface CateringRow {
  id: number;
  code: string;
  name: string;
  contact_email: string;
  contact_phone: string;
  address: string;
  status: string;
  is_active: number;
  settings_json: string;
  created_at: string;
  updated_at: string;
}

export interface UserRow {
  id: number;
  username: string;
  email: string;
  password_hash: string;
  role: UserRole;
  catering_id: number | null;
  account_status: string;
  first_login_completed: number;
  is_active: number;
  created_at: string;
  updated_at: string;
  last_login_at: string | null;
}

export interface StudentRow {
  id: number;
  catering_id: number;
  user_id: number;
  student_id: string;
  email: string;
  password_hash: string;
  name: string;
  department: string;
  hostel_name: string;
  food_category: string;
  profile_photo_url?: string | null;
  first_login_completed: number;
  account_status: string;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface FoodServerRow {
  id: number;
  catering_id: number;
  user_id: number;
  server_code: string;
  email: string;
  name: string;
  counter_name: string;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface AppVariables {
  user: UserRow;
}

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
