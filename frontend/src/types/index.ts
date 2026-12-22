export type UserRole = 'SUPER_ADMIN' | 'STUDENT' | 'FOOD_SERVER' | 'ADMIN';
export type MealType = 'BREAKFAST' | 'LUNCH' | 'SNACKS' | 'DINNER';
export type FoodCategory = 'VEG' | 'NON_VEG';
export type MealAvailability = 'AVAILABLE' | 'NOT_AVAILABLE' | 'EXPIRED' | 'RECEIVED' | 'DISABLED';

export interface AuthTokens {
  otp_required?: boolean;
  first_login?: boolean;
  challenge_token?: string;
  student_id?: string;
  masked_email?: string;
  expires_in_seconds?: number;
  cooldown_seconds?: number;
  message?: string;
  redirect_to?: string;
  access_token: string;
  refresh_token: string;
  token_type: string;
  role: UserRole;
  catering_id?: number | null;
  catering_name?: string | null;
  username: string;
  name: string;
  expires_in_minutes: number;
}

export interface UserProfile {
  user_id: number;
  username: string;
  role: UserRole;
  catering_id?: number | null;
  catering_name?: string | null;
  is_active: boolean;
  name: string;
  student_id?: string;
  email?: string;
  department?: string;
  hostel_name?: string;
  food_category?: FoodCategory;
  first_login_completed?: boolean;
  account_status?: string;
  server_code?: string;
  counter_name?: string;
}

export interface CateringItem {
  id: number;
  code: string;
  name: string;
  contact_email?: string | null;
  contact_phone?: string | null;
  address?: string | null;
  status: 'ACTIVE' | 'SUSPENDED' | string;
  is_active: boolean;
  staff_otp_enabled?: boolean;
  student_count?: number;
  server_count?: number;
  admin_count?: number;
  created_at?: string;
  updated_at?: string;
}

export interface CateringAdminItem {
  id: number;
  catering_id: number;
  user_id: number;
  name: string;
  username: string;
  email: string;
  catering_name: string;
  catering_code: string;
  is_active: boolean;
  created_at: string;
}

export interface SuperAdminDashboardData {
  total_caterings: number;
  active_caterings: number;
  suspended_caterings: number;
  total_students: number;
  total_servers: number;
  today_meals_collected: number;
  caterings: CateringItem[];
}

export interface PlatformSettingItem {
  setting_key: string;
  setting_value: string;
  updated_at?: string;
}

export interface StudentMealCard {
  meal_type: MealType;
  meal_label: string;
  session_id: number;
  session_date: string;
  start_time: string;
  end_time: string;
  timing_display: string;
  is_enabled: boolean;
  veg_menu: string;
  non_veg_menu: string;
  assigned_menu: string;
  special_dish?: string;
  special_dish_available?: boolean;
  availability: MealAvailability;
  collection_status: string;
  can_generate_qr: boolean;
  status_label: string;
  next_available_text: string;
  collected_at: string | null;
  session_expires_at: string;
  active_token: {
    token_id: number;
    expires_at: string;
    generated_at: string;
  } | null;
}

export interface StudentMealsDashboard {
  student_id?: string;
  date: string;
  server_time_ist: string;
  timezone: string;
  meals: StudentMealCard[];
}

export interface GeneratedMealQR {
  token_id: number;
  raw_token: string;
  qr_image: string;
  meal_type: MealType;
  meal_label: string;
  food_category: FoodCategory;
  profile_photo_url?: string | null;
  session_date: string;
  timing_display: string;
  expires_at: string;
  generated_at: string;
}

export interface StudentMealHistoryItem {
  collection_id: number;
  meal_type: MealType;
  meal_label: string;
  food_category: FoodCategory;
  profile_photo_url?: string | null;
  session_date: string;
  collected_at: string;
  server_name: string;
}

export interface ServerDashboardData {
  server_time_ist: string;
  date: string;
  current_session: {
    session_id: number;
    meal_type: MealType;
    meal_label: string;
    start_time: string;
    end_time: string;
    timing_display: string;
    veg_menu: string;
    non_veg_menu: string;
  } | null;
  next_session: {
    meal_type: MealType;
    meal_label: string;
    timing_display: string;
  } | null;
  total_eligible_students: number;
  eligible_veg_students: number;
  eligible_non_veg_students: number;
  total_meals_distributed: number;
  remaining_meals: number;
  veg_meal_count: number;
  non_veg_meal_count: number;
  today_breakdown: Array<{
    meal_type: MealType;
    meal_label: string;
    timing_display: string;
    is_active_now: boolean;
    distributed: number;
    veg_count: number;
    non_veg_count: number;
  }>;
  recent_collections: Array<{
    collection_id: number;
    student_id: string;
    student_name: string;
    department: string;
    hostel_name: string;
    food_category: FoodCategory;
    meal_type: MealType;
    meal_label: string;
    collected_at: string;
    server_name: string;
  }>;
  student_statuses?: Array<{
    student_id: string;
    student_name: string;
    department: string;
    hostel_name: string;
    food_category: FoodCategory;
    meal_type: MealType;
    meal_label: string;
    collection_status: 'Received' | 'Not Received';
    collected_at: string | null;
  }>;
}

export interface VerifiedScanResult {
  token_id: number;
  student_id: string;
  student_name: string;
  department: string;
  hostel_name: string;
  food_category: FoodCategory;
  profile_photo_url?: string | null;
  meal_type: MealType;
  meal_label: string;
  timing_display: string;
  menu_item: string;
  session_date: string;
  token_status: string;
}

export interface ApprovedScanResult {
  collection_id: number;
  student_id: string;
  student_name: string;
  department: string;
  hostel_name: string;
  food_category: FoodCategory;
  profile_photo_url?: string | null;
  meal_type: MealType;
  meal_label: string;
  menu_item: string;
  collected_at: string;
  server_name: string;
  message: string;
}

export interface AdminDashboardData {
  date: string;
  server_time_ist: string;
  active_meal_type: MealType | null;
  total_students: number;
  active_students: number;
  veg_students: number;
  non_veg_students: number;
  total_distributed_today: number;
  rejected_today: number;
  meal_stats: Array<{
    meal_type: MealType;
    meal_label: string;
    timing_display: string;
    is_enabled: boolean;
    is_live: boolean;
    eligible: number;
    collected: number;
    remaining: number;
    veg_collected: number;
    non_veg_collected: number;
  }>;
}

export interface AdminStudent {
  id: number;
  student_id: string;
  email: string;
  name: string;
  department: string;
  hostel_name: string;
  food_category: FoodCategory;
  profile_photo_url?: string | null;
  first_login_completed: boolean;
  account_status: string;
  is_active: boolean;
  created_at: string;
}

export interface AdminServer {
  id: number;
  server_code: string;
  email: string;
  name: string;
  counter_name: string;
  is_active: boolean;
  created_at: string;
}

export interface MealConfigItem {
  meal_type: MealType;
  display_name: string;
  start_time: string;
  end_time: string;
  timing_display: string;
  is_enabled: boolean;
  is_live_now: boolean;
  veg_menu: string;
  non_veg_menu: string;
}

export interface BulkImportRow {
  row_number: number;
  student_id: string;
  name: string;
  department: string;
  hostel_name: string;
  food_category: string;
  email: string;
  status: 'valid' | 'invalid' | 'duplicate';
  reason: string | null;
  profile_photo_url?: string | null;
  photo_status?: 'matched' | 'missing';
  photo_filename?: string | null;
  action?: 'create' | 'update' | 'skip';
}

export interface BulkImportPreviewResponse {
  filename: string;
  total_rows: number;
  valid_count: number;
  invalid_count: number;
  duplicate_count: number;
  skipped_count: number;
  matched_photo_count?: number;
  missing_photo_count?: number;
  unmatched_photos?: string[];
  invalid_photo_files?: string[];
  preview_truncated: boolean;
  preview_limit: number;
  preview_rows: BulkImportRow[];
  rejected_rows: BulkImportRow[];
}

export interface BulkImportCommitResponse {
  filename: string;
  total_rows: number;
  imported_count: number;
  updated_count?: number;
  valid_count: number;
  invalid_count: number;
  duplicate_count: number;
  skipped_count: number;
  matched_photo_count?: number;
  missing_photo_count?: number;
  unmatched_photos?: string[];
  invalid_photo_files?: string[];
  default_password: string;
  skipped_rows: BulkImportRow[];
}

export interface PendingPhotoImportCommitResponse {
  imported_count: number;
  failed_count: number;
  unmatched_count: number;
  skipped_already_assigned_count: number;
  imported_items: PendingPhotoImportPreviewItem[];
  failed_items: PendingPhotoImportPreviewItem[];
  unmatched_items: PendingPhotoImportPreviewItem[];
}

export interface PhotoCollectionLinkItem {
  id: number;
  token: string;
  class_name: string;
  example_roll_number?: string;
  example_email?: string;
  email_domain?: string;
  is_active: boolean;
  expires_at: string | null;
  created_at: string;
  pending_count: number;
  imported_count: number;
}

export interface PendingStudentPhotoItem {
  id: number;
  collection_link_id: number;
  class_name: string;
  roll_number: string;
  submitted_name: string;
  photo_data_url: string;
  original_filename: string;
  mime_type: string;
  file_size_bytes: number;
  status: string;
  created_at: string;
  imported_at: string | null;
  match_status?: 'MATCHED' | 'UNMATCHED' | 'DUPLICATE' | 'ALREADY_ASSIGNED';
  registered_name?: string | null;
  has_existing_photo?: boolean;
  name_mismatch?: boolean;
}

export interface PendingPhotoImportPreviewItem {
  pending_id: number;
  class_name: string;
  roll_number: string;
  submitted_name: string;
  registered_name: string | null;
  student_db_id: number | null;
  photo_data_url: string;
  original_filename: string;
  has_existing_photo: boolean;
  name_mismatch: boolean;
  match_status: 'MATCHED' | 'UNMATCHED' | 'DUPLICATE' | 'ALREADY_ASSIGNED';
  can_import: boolean;
  reason: string;
}

export interface PendingPhotoImportPreviewResponse {
  total_selected: number;
  matched_count: number;
  unmatched_count: number;
  duplicate_count: number;
  already_assigned_count: number;
  name_mismatch_count: number;
  items: PendingPhotoImportPreviewItem[];
}

export interface DropdownOptionItem {
  id: number;
  name: string;
  is_active?: boolean;
  sort_order?: number;
}

export interface AdminRegistrationOptions {
  departments: DropdownOptionItem[];
  years: DropdownOptionItem[];
  hostels: DropdownOptionItem[];
}

export interface PendingStudentRegistrationItem {
  id: number;
  student_id: string;
  name: string;
  email: string;
  department: string;
  year: string;
  food_category: FoodCategory;
  hostel_name: string;
  photo_data_url: string | null;
  original_filename: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  rejection_reason: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface BulkApproveRegistrationsResponse {
  approved_count: number;
  conflict_count: number;
  approved_ids: number[];
  conflicts: Array<{ id: number; student_id: string; reason: string }>;
}

export interface BulkDeleteStudentsResponse {
  requested_count: number;
  deleted_count: number;
  deactivated_count: number;
  missing_ids: number[];
  deleted_ids: number[];
  deactivated_ids: number[];
  deleted_student_codes: string[];
  deactivated_student_codes: string[];
}

export interface StudentDeletePreviewRow {
  row_number: number;
  student_id: string;
  student_db_id: number | null;
  name: string;
  email: string;
  department: string;
  hostel_name: string;
  food_category: string;
  status: 'matched' | 'invalid' | 'duplicate' | 'not_found';
  action: 'delete' | 'deactivate' | 'skip';
  reason: string | null;
}

export interface ServerDeletePreviewRow {
  row_number: number;
  server_code: string;
  name: string;
  email: string;
  counter_name: string;
  status: 'matched' | 'invalid' | 'duplicate' | 'not_found';
  action: 'delete' | 'deactivate' | 'skip';
  reason: string | null;
}

export interface ExcelDeletePreviewResponse<TRow = StudentDeletePreviewRow | ServerDeletePreviewRow> {
  filename: string;
  total_rows: number;
  matched_count: number;
  permanent_delete_count: number;
  deactivate_count: number;
  invalid_count: number;
  duplicate_count: number;
  not_found_count: number;
  skipped_count: number;
  preview_truncated: boolean;
  preview_limit: number;
  preview_rows: TRow[];
  rejected_rows: TRow[];
}

export interface ExcelDeleteCommitResponse<TRow = StudentDeletePreviewRow | ServerDeletePreviewRow> {
  filename: string;
  total_rows: number;
  deleted_count: number;
  deactivated_count: number;
  processed_count: number;
  skipped_count: number;
  deleted_student_codes?: string[];
  deactivated_student_codes?: string[];
  deleted_server_codes?: string[];
  deactivated_server_codes?: string[];
  skipped_rows: TRow[];
}

export interface ServerBulkImportRow {
  row_number: number;
  server_code: string;
  name: string;
  email: string;
  counter_name: string;
  status: 'valid' | 'invalid' | 'duplicate';
  reason: string | null;
}

export interface ServerBulkImportPreviewResponse {
  filename: string;
  total_rows: number;
  valid_count: number;
  invalid_count: number;
  duplicate_count: number;
  skipped_count: number;
  preview_truncated: boolean;
  preview_limit: number;
  preview_rows: ServerBulkImportRow[];
  rejected_rows: ServerBulkImportRow[];
}

export interface ServerBulkImportCommitResponse {
  filename: string;
  total_rows: number;
  imported_count: number;
  valid_count: number;
  invalid_count: number;
  duplicate_count: number;
  skipped_count: number;
  default_password: string;
  skipped_rows: ServerBulkImportRow[];
}

export interface WeeklyMenuCellAdmin {
  day_of_week: number;
  meal_type: MealType;
  meal_label: string;
  regular_dish?: string;
  veg_dish: string;
  non_veg_dish: string;
  veg_special_dish?: string;
  non_veg_special_dish?: string;
  special_dish?: string;
  special_dish_available?: boolean;
  is_published: boolean;
}

export interface WeeklyTimetableDayAdmin {
  day_of_week: number;
  day_name: string;
  meals: Record<MealType, WeeklyMenuCellAdmin>;
}

export interface WeeklyTimetableAdminData {
  is_published: boolean;
  published_at: string | null;
  days: WeeklyTimetableDayAdmin[];
}

export interface StudentWeeklyMenuCell {
  meal_type: MealType;
  meal_label: string;
  dish: string;
  regular_dish?: string;
  is_scheduled: boolean;
  special_dish?: string;
  special_dish_available?: boolean;
}

export interface StudentWeeklyMenuDay {
  day_of_week: number;
  day_name: string;
  is_today: boolean;
  meals: Record<MealType, StudentWeeklyMenuCell>;
}

export interface StudentWeeklyMenuData {
  food_category: FoodCategory;
  is_published: boolean;
  published_at: string | null;
  today_day_of_week: number;
  days: StudentWeeklyMenuDay[];
}

export interface DateMealMenuItem {
  id: number;
  meal_date: string;
  meal_type: MealType;
  meal_label: string;
  veg_dish: string;
  non_veg_dish: string;
  description: string;
  updated_at: string;
}

export interface GenerateTokensResult {
  meal_date: string;
  meal_type: MealType;
  meal_label: string;
  session_id: number;
  generated_count: number;
  skipped_count: number;
  total_active_students: number;
}

export interface StudentSavedMenuEntry {
  id: number;
  meal_date: string;
  meal_type: MealType;
  meal_label: string;
  dish: string;
  description: string;
}

export interface StudentSavedMenusResponse {
  food_category: FoodCategory;
  menus: StudentSavedMenuEntry[];
}

export interface StudentTokenItem {
  token_id: number;
  meal_date: string;
  meal_type: MealType;
  meal_label: string;
  timing_display: string;
  food_category: FoodCategory;
  special_dish_name?: string | null;
  status: 'ACTIVE' | 'USED' | 'EXPIRED' | 'REVOKED';
  raw_token: string | null;
  qr_image: string | null;
  expires_at: string;
  generated_at: string;
  used_at: string | null;
}

export type ComplaintStatus = 'OPEN' | 'IN_REVIEW' | 'RESOLVED';
export type ComplaintMealType = MealType | 'GENERAL';

export interface FoodComplaintItem {
  id: number;
  catering_id?: number;
  student_id?: number;
  student_roll_no?: string;
  student_name?: string;
  department?: string;
  hostel_name?: string;
  food_category?: FoodCategory;
  profile_photo_url?: string | null;
  meal_type: ComplaintMealType;
  meal_date: string;
  subject: string;
  description: string;
  photo_url?: string | null;
  status: ComplaintStatus;
  admin_reply: string;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}



