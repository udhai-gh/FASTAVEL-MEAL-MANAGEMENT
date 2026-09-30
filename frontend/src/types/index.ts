export interface User {
  id: number;
  username: string;
  role: 'STUDENT' | 'MESS_SERVER' | 'ADMIN';
  is_active: boolean;
  name: string;
  profile_details?: Record<string, string> | null;
}

export interface AuthTokens {
  access_token: string;
  refresh_token: string;
  token_type: string;
  role: string;
  user_id: number;
  name: string;
}

export interface DinnerSession {
  id: number;
  session_date: string;
  meal_type: string;
  start_time: string;
  end_time: string;
  is_active?: boolean;
}

export interface DinnerToken {
  token_id: number;
  status: 'ACTIVE' | 'USED' | 'EXPIRED' | 'REVOKED';
  expires_at: string;
  generated_at?: string;
  raw_token?: string;
  qr_image?: string;
}

export interface MealServing {
  serving_id: number;
  served_at: string;
  dinner_date?: string;
  meal_type?: string;
}

export interface TodayDinnerStatus {
  eligible: boolean;
  reason: string;
  message: string;
  session: DinnerSession | null;
  active_token: DinnerToken | null;
  serving: MealServing | null;
}

export interface StudentProfile {
  student_id: string;
  name: string;
  email: string;
  hostel: string;
  block: string;
  room_number: string;
  profile_photo?: string | null;
  is_active: boolean;
}

export interface VerifiedStudent {
  token_id: number;
  status: string;
  expires_at: string;
  student_name: string;
  student_id: string;
  hostel: string;
  block: string;
  room_number: string;
  profile_photo?: string | null;
  dinner_date: string;
  meal_type: string;
}

export interface APIResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

export interface APIError {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}
