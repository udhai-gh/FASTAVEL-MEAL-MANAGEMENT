import api from './api';
import type { AuthTokens, User } from '../types';

export const authService = {
  studentLogin: (username: string, password: string) =>
    api.post<{ data: AuthTokens }>('/auth/student/login', { username, password }),

  serverLogin: (username: string, password: string) =>
    api.post<{ data: AuthTokens }>('/auth/server/login', { username, password }),

  adminLogin: (username: string, password: string) =>
    api.post<{ data: AuthTokens }>('/auth/admin/login', { username, password }),

  refresh: (refresh_token: string) =>
    api.post<{ data: AuthTokens }>('/auth/refresh', { refresh_token }),

  logout: () => api.post('/auth/logout'),

  me: () => api.get<{ data: User }>('/auth/me'),
};

export const studentService = {
  getProfile: () => api.get('/student/profile'),
  getTodayDinner: () => api.get('/student/dinner/today'),
  generateToken: () => api.post('/student/dinner/token'),
  getHistory: () => api.get('/student/dinner/history'),
};

export const serverService = {
  getDashboard: () => api.get('/server/dashboard'),
  verifyToken: (raw_token: string) => api.post('/server/dinner/verify', { raw_token }),
  approveToken: (token_id: number) => api.post('/server/dinner/approve', { token_id }),
  getRecentServings: () => api.get('/server/recent-servings'),
};

export const adminService = {
  getDashboard: () => api.get('/admin/dashboard'),
  listStudents: () => api.get('/admin/students'),
  createStudent: (data: Record<string, string>) => api.post('/admin/students', data),
  updateStudent: (id: number, data: Record<string, string>) => api.put(`/admin/students/${id}`, data),
  toggleStudentStatus: (id: number) => api.patch(`/admin/students/${id}/status`),
  listServers: () => api.get('/admin/servers'),
  createServer: (data: Record<string, string>) => api.post('/admin/servers', data),
  toggleServerStatus: (id: number) => api.patch(`/admin/servers/${id}/status`),
  listSessions: () => api.get('/admin/dinner-sessions'),
  createSession: (data: Record<string, string>) => api.post('/admin/dinner-sessions', data),
  listServings: () => api.get('/admin/servings'),
  listRejected: () => api.get('/admin/rejected-attempts'),
  listAuditLogs: () => api.get('/admin/audit-logs'),
};
