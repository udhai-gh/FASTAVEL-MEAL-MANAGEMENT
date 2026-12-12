import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import type { UserRole } from '../types';

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: UserRole[];
}

const roleHome: Record<UserRole, string> = {
  SUPER_ADMIN: '/super-admin/dashboard',
  STUDENT: '/student/dashboard',
  FOOD_SERVER: '/server/dashboard',
  ADMIN: '/admin/dashboard',
};

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children, allowedRoles }) => {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#0B0F14] flex flex-col items-center justify-center gap-3">
        <div className="w-10 h-10 rounded-full border-4 border-emerald-500/20 border-t-[#10B981] animate-spin" />
        <p className="text-sm font-medium text-[#9CA3AF]">Loading Fastavel...</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={roleHome[user.role] || '/login'} replace />;
  }

  return <>{children}</>;
};
