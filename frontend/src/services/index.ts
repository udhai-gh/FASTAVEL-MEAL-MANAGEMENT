import { api } from './api';
import type { MealType } from '../types';

export const authService = {
  login: (username: string, password: string) =>
    api.post('/auth/login', { username, password }),
  verifyOtp: (challenge_token: string, otp: string) =>
    api.post('/auth/verify-otp', { challenge_token, otp }),
  resendOtp: (challenge_token: string) =>
    api.post('/auth/resend-otp', { challenge_token }),
  forgotPassword: (username: string) =>
    api.post('/auth/forgot-password', { username }),
  resetPassword: (challenge_token: string, otp: string, new_password: string) =>
    api.post('/auth/reset-password', { challenge_token, otp, new_password }),
  studentLogin: (username: string, password: string) =>
    api.post('/auth/student/login', { username, password }),
  studentRegister: (payload: {
    student_id: string;
    name: string;
    email: string;
    department: string;
    hostel_name: string;
    password: string;
  }) => api.post('/auth/student/register', payload),
  verifyStudentOtp: (challenge_token: string, otp: string) =>
    api.post('/auth/student/verify-otp', { challenge_token, otp }),
  resendStudentOtp: (challenge_token: string) =>
    api.post('/auth/student/resend-otp', { challenge_token }),
  serverLogin: (username: string, password: string) =>
    api.post('/auth/server/login', { username, password }),
  adminLogin: (username: string, password: string) =>
    api.post('/auth/admin/login', { username, password }),
  getMe: () => api.get('/auth/me'),
  changePassword: (current_password: string, new_password: string) =>
    api.post('/auth/change-password', { current_password, new_password }),
  logout: (refresh_token: string | null) => api.post('/auth/logout', { refresh_token }),
};

export const studentService = {
  getProfile: () => api.get('/student/profile'),
  updateProfile: (payload: { name?: string; department?: string; hostel_name?: string }) =>
    api.put('/student/profile', payload),
  uploadProfilePhoto: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return api.post('/student/profile/photo', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  deleteProfilePhoto: () => api.delete('/student/profile/photo'),
  getTodayMeals: () => api.get('/student/meals/today'),
  getWeeklyMenu: () => api.get('/student/weekly-menu'),
  getSavedMenus: () => api.get('/student/meal-menus'),
  getMyTokens: () => api.get('/student/tokens'),
  generateMealQR: (mealType: MealType) => api.post(`/student/meals/${mealType}/qr`),
  getHistory: () => api.get('/student/meals/history'),
  listComplaints: () => api.get('/student/complaints'),
  submitComplaint: (payload: {
    meal_type: string;
    meal_date: string;
    subject: string;
    description: string;
  }) => api.post('/student/complaints', payload),
};

export const serverService = {
  getDashboard: () => api.get('/server/dashboard'),
  getProfile: () => api.get('/server/profile'),
  changePassword: (current_password: string, new_password: string) =>
    api.post('/server/change-password', { current_password, new_password }),
  verifyQR: (token: string) => api.post('/server/scan/verify', { token }),
  approveQR: (token_id: number) => api.post('/server/scan/approve', { token_id }),
  getRecentCollections: () => api.get('/server/recent-collections'),
};

const downloadBlobFile = async (endpoint: string, filename: string) => {
  const res = await api.get(endpoint, { responseType: 'blob' });
  const url = window.URL.createObjectURL(new Blob([res.data]));
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
};

const uploadSpreadsheet = (endpoint: string, file: File) => {
  const formData = new FormData();
  formData.append('file', file);
  return api.post(endpoint, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 120000,
  });
};

const uploadStudentImportBundle = (
  url: string,
  file: File,
  photosZip?: File | null,
  overwriteExisting?: boolean
) => {
  const form = new FormData();
  form.append('file', file);
  if (photosZip) form.append('photos_zip', photosZip);
  if (overwriteExisting) form.append('overwrite_existing', 'true');
  return api.post(url, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 120000,
  });
};

export const adminService = {
  getDashboard: () => api.get('/admin/dashboard'),
  listStudents: (params?: { search?: string; food_category?: string }) =>
    api.get('/admin/students', { params }),
  createStudent: (payload: Record<string, unknown>) => api.post('/admin/students', payload),
  updateStudent: (id: number, payload: Record<string, unknown>) => api.put(`/admin/students/${id}`, payload),
  toggleStudentStatus: (id: number) => api.patch(`/admin/students/${id}/status`),
  deleteStudent: (id: number) => api.delete(`/admin/students/${id}`),
  bulkDeleteStudents: (studentIds: number[]) =>
    api.delete('/admin/students', { data: { student_ids: studentIds } }),
  downloadStudentTemplate: (format: 'default' | 'zip' = 'zip') =>
    downloadBlobFile(
      format === 'zip' ? '/admin/students/bulk-import/template?format=zip' : '/admin/students/bulk-import/template',
      'fastavel_students_template.xlsx'
    ),
  previewBulkImportStudents: (file: File, photosZip?: File | null, overwriteExisting?: boolean) =>
    uploadStudentImportBundle('/admin/students/bulk-import/preview', file, photosZip, overwriteExisting),
  commitBulkImportStudents: (file: File, photosZip?: File | null, overwriteExisting?: boolean) =>
    uploadStudentImportBundle('/admin/students/bulk-import/commit', file, photosZip, overwriteExisting),
  bulkUploadStudentPhotos: (items: Array<{ student_id: string; photo_data_url: string }>) =>
    api.post('/admin/students/bulk-photos', { items }, { timeout: 120000 }),
  exportStudentsExcel: () =>
    downloadBlobFile('/admin/students/export-excel', 'fastavel_students_export.xlsx'),
  downloadStudentDeleteTemplate: () =>
    downloadBlobFile('/admin/students/bulk-delete/template', 'fastavel_students_delete_template.xlsx'),
  previewStudentExcelDelete: (file: File) =>
    uploadSpreadsheet('/admin/students/bulk-delete/preview', file),
  commitStudentExcelDelete: (file: File) =>
    uploadSpreadsheet('/admin/students/bulk-delete/commit', file),
  listServers: () => api.get('/admin/servers'),
  createServer: (payload: Record<string, unknown>) => api.post('/admin/servers', payload),
  updateServer: (id: number, payload: Record<string, unknown>) => api.put(`/admin/servers/${id}`, payload),
  toggleServerStatus: (id: number) => api.patch(`/admin/servers/${id}/status`),
  deleteServer: (id: number) => api.delete(`/admin/servers/${id}`),
  exportServersExcel: () =>
    downloadBlobFile('/admin/servers/export-excel', 'fastavel_servers_export.xlsx'),
  downloadServerTemplate: () =>
    downloadBlobFile('/admin/servers/bulk-import/template', 'fastavel_servers_template.xlsx'),
  previewServerBulkImport: (file: File) =>
    uploadSpreadsheet('/admin/servers/bulk-import/preview', file),
  commitServerBulkImport: (file: File) =>
    uploadSpreadsheet('/admin/servers/bulk-import/commit', file),
  createPhotoCollectionLink: (payload?: {
    class_name?: string;
    expires_in_days?: number | null;
    example_roll_number?: string;
    example_email?: string;
  }) => api.post('/admin/photo-collection/links', payload ?? {}),
  listPhotoCollectionLinks: () => api.get('/admin/photo-collection/links'),
  togglePhotoCollectionLink: (linkId: number) => api.patch(`/admin/photo-collection/links/${linkId}/toggle`),
  listPendingPhotos: (params?: { status?: string; link_id?: number }) =>
    api.get('/admin/photo-collection/pending', { params }),
  deletePendingPhoto: (photoId: number) => api.delete(`/admin/photo-collection/pending/${photoId}`),
  bulkDeletePendingPhotos: (pendingPhotoIds: number[]) =>
    api.post('/admin/photo-collection/pending/bulk-delete', { pending_photo_ids: pendingPhotoIds }),
  previewPendingPhotoImport: (payload: { pending_photo_ids?: number[]; overwrite_existing?: boolean }) =>
    api.post('/admin/photo-collection/import/preview', payload),
  commitPendingPhotoImport: (payload: { pending_photo_ids?: number[]; overwrite_existing?: boolean }) =>
    api.post('/admin/photo-collection/import/commit', payload),
  downloadServerDeleteTemplate: () =>
    downloadBlobFile('/admin/servers/bulk-delete/template', 'fastavel_servers_delete_template.xlsx'),
  previewServerExcelDelete: (file: File) =>
    uploadSpreadsheet('/admin/servers/bulk-delete/preview', file),
  commitServerExcelDelete: (file: File) =>
    uploadSpreadsheet('/admin/servers/bulk-delete/commit', file),
  listMealConfigs: () => api.get('/admin/meal-configs'),
  updateMealConfig: (mealType: MealType, payload: Record<string, unknown>) =>
    api.put(`/admin/meal-configs/${mealType}`, payload),
  getWeeklyTimetable: () => api.get('/admin/weekly-timetable'),
  saveWeeklyTimetable: (payload: {
    entries: Array<{
      day_of_week: number;
      meal_type: MealType;
      meal_date?: string;
      regular_dish?: string;
      veg_dish: string;
      non_veg_dish: string;
      veg_special_dish?: string;
      non_veg_special_dish?: string;
      special_dish?: string;
      special_dish_available?: boolean;
    }>;
    publish: boolean;
  }) => api.put('/admin/weekly-timetable', payload),
  listMealMenus: (mealDate?: string) =>
    api.get('/admin/meal-menus', { params: mealDate ? { meal_date: mealDate } : undefined }),
  createMealMenu: (payload: {
    meal_date: string;
    meal_type: MealType;
    veg_dish: string;
    non_veg_dish: string;
    description?: string;
  }) => api.post('/admin/meal-menus', payload),
  updateMealMenu: (
    id: number,
    payload: {
      meal_date: string;
      meal_type: MealType;
      veg_dish: string;
      non_veg_dish: string;
      description?: string;
    }
  ) => api.put(`/admin/meal-menus/${id}`, payload),
  deleteMealMenu: (id: number) => api.delete(`/admin/meal-menus/${id}`),
  generateMealTokens: (payload: { meal_date: string; meal_type: MealType }) =>
    api.post('/admin/tokens/generate', payload),
  listCollections: (params?: { meal_type?: string; session_date?: string }) =>
    api.get('/admin/collections', { params }),
  exportCollectionsCsv: async (params?: { meal_type?: string; session_date?: string }) => {
    const res = await api.get('/admin/collections/export', { params, responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `fastavel_meals_report.csv`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },
  listRejectedAttempts: () => api.get('/admin/rejected-attempts'),
  exportRejectedCsv: async () => {
    const res = await api.get('/admin/rejected-attempts/export', { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `fastavel_rejected_report.csv`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },
  listAuditLogs: () => api.get('/admin/audit-logs'),
  getRegistrationOptions: () => api.get('/admin/registrations/options'),
  createRegistrationOption: (kind: 'departments' | 'years' | 'hostels', payload: { name: string; sort_order?: number }) =>
    api.post(`/admin/registrations/options/${kind}`, payload),
  updateRegistrationOption: (
    kind: 'departments' | 'years' | 'hostels',
    id: number,
    payload: { name?: string; is_active?: boolean; sort_order?: number }
  ) => api.put(`/admin/registrations/options/${kind}/${id}`, payload),
  deleteRegistrationOption: (kind: 'departments' | 'years' | 'hostels', id: number) =>
    api.delete(`/admin/registrations/options/${kind}/${id}`),
  listRegistrations: (params?: { search?: string; department?: string; year?: string; status?: string }) =>
    api.get('/admin/registrations', { params }),
  approveRegistration: (id: number) => api.post(`/admin/registrations/${id}/approve`),
  bulkApproveRegistrations: (registrationIds: number[]) =>
    api.post('/admin/registrations/bulk-approve', { registration_ids: registrationIds }),
  rejectRegistration: (id: number, reason?: string) =>
    api.post(`/admin/registrations/${id}/reject`, { reason }),
  deleteRegistration: (id: number) => api.delete(`/admin/registrations/${id}`),
  getCateringProfile: () => api.get('/admin/catering-profile'),
  updateCateringProfile: (payload: {
    name?: string;
    contact_email?: string | null;
    contact_phone?: string | null;
    address?: string | null;
    staff_otp_enabled?: boolean;
  }) => api.put('/admin/catering-profile', payload),
  listComplaints: (params?: { status?: string; meal_type?: string }) =>
    api.get('/admin/complaints', { params }),
  updateComplaint: (id: number, payload: { status?: string; admin_reply?: string }) =>
    api.patch(`/admin/complaints/${id}`, payload),
};

export const superAdminService = {
  getDashboard: () => api.get('/super-admin/dashboard'),
  listCaterings: () => api.get('/super-admin/caterings'),
  createCatering: (payload: {
    code: string;
    name: string;
    contact_email?: string;
    contact_phone?: string;
    address?: string;
  }) => api.post('/super-admin/caterings', payload),
  updateCatering: (
    id: number,
    payload: {
      code?: string;
      name?: string;
      contact_email?: string;
      contact_phone?: string;
      address?: string;
      status?: string;
      is_active?: boolean;
    }
  ) => api.put(`/super-admin/caterings/${id}`, payload),
  toggleCateringStatus: (id: number, status?: 'ACTIVE' | 'SUSPENDED') =>
    api.patch(`/super-admin/caterings/${id}/status`, status ? { status } : {}),
  listCateringAdmins: () => api.get('/super-admin/catering-admins'),
  createCateringAdmin: (payload: {
    catering_id: number;
    username: string;
    email: string;
    name: string;
    password: string;
  }) => api.post('/super-admin/catering-admins', payload),
  updateCateringAdmin: (
    id: number,
    payload: {
      catering_id?: number;
      username?: string;
      email?: string;
      name?: string;
      password?: string;
    }
  ) => api.put(`/super-admin/catering-admins/${id}`, payload),
  toggleCateringAdminStatus: (id: number) =>
    api.patch(`/super-admin/catering-admins/${id}/status`),
  getSettings: () => api.get('/super-admin/settings'),
  updateSettings: (settings: Record<string, string>) =>
    api.put('/super-admin/settings', { settings }),
  listAuditLogs: (cateringId?: number | 'platform') =>
    api.get('/super-admin/audit-logs', {
      params: cateringId !== undefined ? { catering_id: cateringId } : undefined,
    }),
};

export const publicPhotoService = {
  getLinkInfo: (token: string) => api.get(`/public/photo-collection/${encodeURIComponent(token)}`),
  submitPhoto: (token: string, formData: FormData) =>
    api.post(`/public/photo-collection/${encodeURIComponent(token)}/submit`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60000,
    }),
  getRegistrationOptions: (token: string) =>
    api.get(`/public/photo-collection/${encodeURIComponent(token)}/registration-options`),
  submitRegistration: (token: string, formData: FormData) =>
    api.post(`/public/photo-collection/${encodeURIComponent(token)}/register`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60000,
    }),
};
