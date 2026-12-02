import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { FoodCategoryBadge } from '../components/FoodCategoryBadge';
import {
  CalendarClock,
  ClipboardList,
  Clock,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  ScanLine,
  ShieldAlert,
  ShieldCheck,
  User,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type { UserRole } from '../types';

interface NavItem {
  to: string;
  label: string;
  shortLabel?: string;
  icon: React.ReactNode;
}

const navByRole: Record<UserRole, NavItem[]> = {
  STUDENT: [
    { to: '/student/dashboard', label: 'Today’s Meals', shortLabel: 'Meals', icon: <LayoutDashboard className="w-4 h-4" /> },
    { to: '/student/history', label: 'Meal History', shortLabel: 'History', icon: <History className="w-4 h-4" /> },
    { to: '/student/profile', label: 'My Profile', shortLabel: 'Profile', icon: <User className="w-4 h-4" /> },
  ],
  FOOD_SERVER: [
    { to: '/server/dashboard', label: 'Live Counter', shortLabel: 'Counter', icon: <LayoutDashboard className="w-4 h-4" /> },
    { to: '/server/scanner', label: 'QR Scanner', shortLabel: 'Scan QR', icon: <ScanLine className="w-4 h-4" /> },
    { to: '/server/history', label: 'Recent Scans', shortLabel: 'History', icon: <History className="w-4 h-4" /> },
  ],
  ADMIN: [
    { to: '/admin/dashboard', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
    { to: '/admin/meals', label: 'Meal Timings & Menu', icon: <CalendarClock className="w-4 h-4" /> },
    { to: '/admin/students', label: 'Students', icon: <Users className="w-4 h-4" /> },
    { to: '/admin/servers', label: 'Food Servers', icon: <ShieldCheck className="w-4 h-4" /> },
    { to: '/admin/collections', label: 'Meal Collections', icon: <ClipboardList className="w-4 h-4" /> },
    { to: '/admin/rejected', label: 'Rejected & Audit', icon: <ShieldAlert className="w-4 h-4" /> },
  ],
};

function useKolkataClock() {
  const [nowStr, setNowStr] = useState('');
  useEffect(() => {
    const update = () => {
      setNowStr(
        new Date().toLocaleTimeString('en-IN', {
          timeZone: 'Asia/Kolkata',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true,
        })
      );
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, []);
  return nowStr;
}

const AppLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const istClock = useKolkataClock();

  const items = user ? navByRole[user.role] || [] : [];

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-68 lg:w-72 bg-white border-r border-slate-200/80 flex-col flex-shrink-0 sticky top-0 h-screen">
        <div className="p-6 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shadow-sm shadow-emerald-600/20">
              <UtensilsCrossed className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="font-extrabold text-slate-900 tracking-tight text-base leading-tight">
                Fastavel
              </h1>
              <p className="text-[11px] font-medium text-slate-500">Meal Management</p>
            </div>
          </div>
        </div>

        {/* User Profile Card */}
        {user && (
          <div className="p-4 mx-3 mt-4 rounded-2xl bg-slate-50 border border-slate-200/70">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 truncate">{user.name}</p>
                <p className="text-xs font-mono text-slate-500 truncate mt-0.5">{user.username}</p>
              </div>
              {user.food_category && <FoodCategoryBadge category={user.food_category} size="sm" />}
            </div>
            <div className="mt-2.5 flex items-center justify-between text-[11px]">
              <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 font-semibold text-slate-600">
                {user.role.replace('_', ' ')}
              </span>
              {user.hostel_name && (
                <span className="text-slate-500 truncate max-w-[110px]">{user.hostel_name}</span>
              )}
            </div>
          </div>
        )}

        {/* Navigation */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {items.map((item) => {
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                  active
                    ? 'bg-emerald-50 text-emerald-700 shadow-sm shadow-emerald-600/5 border border-emerald-200/80'
                    : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                }`}
              >
                {item.icon}
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* IST Clock + Sign Out */}
        <div className="p-4 border-t border-slate-100 space-y-3">
          <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/60 text-xs">
            <span className="flex items-center gap-1.5 text-slate-500 font-medium">
              <Clock className="w-3.5 h-3.5 text-emerald-600" />
              IST
            </span>
            <span className="font-mono font-semibold text-slate-800">{istClock}</span>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-rose-600 hover:bg-rose-50 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="md:hidden sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200/80 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center">
            <UtensilsCrossed className="w-4 h-4 text-white" />
          </div>
          <div>
            <p className="font-extrabold text-slate-900 text-sm leading-none">Fastavel</p>
            <p className="text-[10px] font-mono text-slate-500 mt-0.5">{istClock} IST</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {user?.food_category && <FoodCategoryBadge category={user.food_category} size="sm" />}
          <button
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="p-2 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors"
            aria-label="Toggle Menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Mobile Drawer (especially useful for Admin's 6 tabs) */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-sm" onClick={() => setMobileMenuOpen(false)}>
          <div
            className="w-72 bg-white h-full p-5 flex flex-col justify-between shadow-2xl animate-pop-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <div className="flex items-center justify-between mb-5">
                <span className="font-extrabold text-slate-900">Fastavel Menu</span>
                <button onClick={() => setMobileMenuOpen(false)} className="p-1.5 rounded-lg bg-slate-100">
                  <X className="w-4 h-4" />
                </button>
              </div>
              {user && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 mb-4">
                  <p className="font-bold text-slate-900 text-sm">{user.name}</p>
                  <p className="text-xs font-mono text-slate-500">{user.username}</p>
                </div>
              )}
              <nav className="space-y-1">
                {items.map((item) => {
                  const active = location.pathname === item.to;
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      onClick={() => setMobileMenuOpen(false)}
                      className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold ${
                        active ? 'bg-emerald-50 text-emerald-700' : 'text-slate-600'
                      }`}
                    >
                      {item.icon}
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            </div>
            <button
              onClick={handleLogout}
              className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-rose-600 bg-rose-50"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 pb-24 md:pb-8">
        <div className="max-w-6xl mx-auto p-4 sm:p-6 lg:p-8">{children}</div>
      </main>

      {/* Mobile Thumb-Friendly Bottom Bar for Student & Food Server */}
      {user && user.role !== 'ADMIN' && (
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-3 py-1.5 flex items-center justify-around">
          {items.map((item) => {
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex flex-col items-center gap-1 px-4 py-1.5 rounded-xl text-[11px] font-semibold transition-colors ${
                  active ? 'text-emerald-600 bg-emerald-50/70' : 'text-slate-500'
                }`}
              >
                {item.icon}
                <span>{item.shortLabel || item.label}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
};

export default AppLayout;
