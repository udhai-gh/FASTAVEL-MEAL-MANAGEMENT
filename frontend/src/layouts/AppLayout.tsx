import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import {
  UtensilsCrossed,
  LayoutDashboard,
  QrCode,
  History,
  User,
  LogOut,
  ShieldCheck,
  Users,
  Calendar,
  XCircle,
  ClipboardList,
  Scan,
  CheckCircle2,
} from 'lucide-react';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
}

const studentNav: NavItem[] = [
  { to: '/student/dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
  { to: '/student/dinner', label: "Today's Dinner", icon: <QrCode className="w-4 h-4" /> },
  { to: '/student/history', label: 'Dinner History', icon: <History className="w-4 h-4" /> },
  { to: '/student/profile', label: 'My Profile', icon: <User className="w-4 h-4" /> },
];

const serverNav: NavItem[] = [
  { to: '/server/dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
  { to: '/server/scanner', label: 'QR Scanner', icon: <Scan className="w-4 h-4" /> },
  { to: '/server/history', label: 'Recent Servings', icon: <History className="w-4 h-4" /> },
];

const adminNav: NavItem[] = [
  { to: '/admin/dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
  { to: '/admin/students', label: 'Students', icon: <Users className="w-4 h-4" /> },
  { to: '/admin/servers', label: 'Servers', icon: <ShieldCheck className="w-4 h-4" /> },
  { to: '/admin/dinner-sessions', label: 'Dinner Sessions', icon: <Calendar className="w-4 h-4" /> },
  { to: '/admin/servings', label: 'Servings', icon: <CheckCircle2 className="w-4 h-4" /> },
  { to: '/admin/rejected-attempts', label: 'Rejected', icon: <XCircle className="w-4 h-4" /> },
  { to: '/admin/audit-logs', label: 'Audit Logs', icon: <ClipboardList className="w-4 h-4" /> },
];

const roleNav: Record<string, NavItem[]> = {
  STUDENT: studentNav,
  MESS_SERVER: serverNav,
  ADMIN: adminNav,
};

const roleBadgeClass: Record<string, string> = {
  STUDENT: 'bg-green-100 text-green-700',
  MESS_SERVER: 'bg-blue-100 text-blue-700',
  ADMIN: 'bg-purple-100 text-purple-700',
};

const AppLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const navItems = user ? roleNav[user.role] || [] : [];

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Sidebar */}
      <aside className="w-64 bg-white border-r border-slate-200 flex flex-col flex-shrink-0">
        {/* Logo */}
        <div className="p-6 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-green-600 flex items-center justify-center">
              <UtensilsCrossed className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="font-bold text-slate-900 text-sm">Smart Mess</p>
              <p className="text-xs text-slate-500">Meal System</p>
            </div>
          </div>
        </div>

        {/* User info */}
        {user && (
          <div className="p-4 border-b border-slate-100">
            <p className="text-sm font-semibold text-slate-800 truncate">{user.name}</p>
            <span className={`inline-block text-xs px-2 py-0.5 rounded-full font-medium mt-1 ${roleBadgeClass[user.role] || 'bg-slate-100 text-slate-600'}`}>
              {user.role.replace('_', ' ')}
            </span>
          </div>
        )}

        {/* Nav */}
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                  active
                    ? 'bg-green-50 text-green-700 border border-green-200'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                {item.icon}
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Logout */}
        <div className="p-3 border-t border-slate-100">
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-red-500 hover:bg-red-50 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 overflow-auto">
        <div className="p-6 max-w-5xl mx-auto">{children}</div>
      </main>
    </div>
  );
};

export default AppLayout;
