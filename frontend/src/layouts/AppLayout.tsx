import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { FoodCategoryBadge } from '../components/FoodCategoryBadge';
import {
  Building2,
  CalendarClock,
  CalendarDays,
  ClipboardList,
  Clock,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  ScanLine,
  Settings,
  ShieldAlert,
  ShieldCheck,
  User,
  UserPlus,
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
  SUPER_ADMIN: [
    { to: '/super-admin/dashboard', label: 'Platform Overview', shortLabel: 'Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
    { to: '/super-admin/caterings', label: 'Catering Companies', shortLabel: 'Caterings', icon: <Building2 className="w-4 h-4" /> },
    { to: '/super-admin/audits', label: 'Audit Logs', shortLabel: 'Audits', icon: <ShieldAlert className="w-4 h-4" /> },
    { to: '/super-admin/settings', label: 'Platform Settings', shortLabel: 'Settings', icon: <Settings className="w-4 h-4" /> },
  ],
  STUDENT: [
    { to: '/student/dashboard', label: 'Today’s Meals', shortLabel: 'Meals', icon: <LayoutDashboard className="w-4 h-4" /> },
    { to: '/student/weekly-menu', label: 'Weekly Mess Menu', shortLabel: 'Menu', icon: <CalendarDays className="w-4 h-4" /> },
    { to: '/student/history', label: 'Meal History', shortLabel: 'History', icon: <History className="w-4 h-4" /> },
    { to: '/student/profile', label: 'My Profile', shortLabel: 'Profile', icon: <User className="w-4 h-4" /> },
  ],
  FOOD_SERVER: [
    { to: '/server/dashboard', label: 'Live Counter', shortLabel: 'Counter', icon: <LayoutDashboard className="w-4 h-4" /> },
    { to: '/server/scanner', label: 'QR Scanner', shortLabel: 'Scan QR', icon: <ScanLine className="w-4 h-4" /> },
    { to: '/server/history', label: 'Recent Scans', shortLabel: 'History', icon: <History className="w-4 h-4" /> },
    { to: '/server/profile', label: 'Profile', shortLabel: 'Profile', icon: <User className="w-4 h-4" /> },
  ],
  ADMIN: [
    { to: '/admin/dashboard', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
    { to: '/admin/weekly-menu', label: 'Weekly Mess Menu', icon: <UtensilsCrossed className="w-4 h-4" /> },
    { to: '/admin/meals', label: 'Meal Timings', icon: <CalendarClock className="w-4 h-4" /> },
    { to: '/admin/students', label: 'Students', icon: <Users className="w-4 h-4" /> },
    { to: '/admin/registrations', label: 'Registrations', icon: <UserPlus className="w-4 h-4" /> },
    { to: '/admin/servers', label: 'Food Servers', icon: <ShieldCheck className="w-4 h-4" /> },
    { to: '/admin/collections', label: 'Meal Collections', icon: <ClipboardList className="w-4 h-4" /> },
    { to: '/admin/rejected', label: 'Rejected & Audit', icon: <ShieldAlert className="w-4 h-4" /> },
    { to: '/admin/catering-profile', label: 'Catering Profile', icon: <Building2 className="w-4 h-4" /> },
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

  const isServerRoute = location.pathname.startsWith('/server');
  const effectiveRole: UserRole | undefined = isServerRoute ? 'FOOD_SERVER' : user?.role;
  const items = effectiveRole ? navByRole[effectiveRole] || [] : [];

  const handleLogout = () => {
    if (user) {
      logout();
    }
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-[#0B0F14] text-[#F9FAFB] flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-68 lg:w-72 bg-[#111820] border-r border-[#263442] flex-col flex-shrink-0 sticky top-0 h-screen">
        <div className="p-6 border-b border-[#263442]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#10B981] to-[#34D399] flex items-center justify-center shadow-lg shadow-emerald-950/50">
              <UtensilsCrossed className="w-5 h-5 text-slate-950" strokeWidth={2.3} />
            </div>
            <div>
              <h1 className="font-extrabold text-[#F9FAFB] tracking-tight text-base leading-tight">
                Fastavel
              </h1>
              <p className="text-[11px] font-medium text-[#9CA3AF]">Meal Management</p>
            </div>
          </div>
        </div>

        {/* User Profile Card */}
        {(user || isServerRoute) && (
          <div className="p-4 mx-3 mt-4 rounded-2xl bg-[#151D27] border border-[#263442]">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#F9FAFB] truncate">
                  {isServerRoute && user?.role !== 'FOOD_SERVER'
                    ? 'Food Server Portal'
                    : user?.name || 'Food Server Portal'}
                </p>
                <p className="text-xs font-mono text-[#9CA3AF] truncate mt-0.5">
                  {isServerRoute && user?.role !== 'FOOD_SERVER'
                    ? 'Direct Access'
                    : user?.username || 'Direct Access'}
                </p>
              </div>
              {user?.food_category && !isServerRoute && <FoodCategoryBadge category={user.food_category} size="sm" />}
            </div>
            <div className="mt-2.5 flex items-center justify-between text-[11px] gap-1.5">
              <span className="px-2 py-0.5 rounded-md bg-[#1B2633] border border-[#263442] font-semibold text-[#34D399]">
                {(effectiveRole || 'FOOD_SERVER').replace('_', ' ')}
              </span>
              {user?.catering_name && user.role !== 'SUPER_ADMIN' ? (
                <span className="text-[#9CA3AF] truncate max-w-[125px]" title={user.catering_name}>
                  {user.catering_name}
                </span>
              ) : user?.hostel_name && !isServerRoute ? (
                <span className="text-[#9CA3AF] truncate max-w-[110px]">{user.hostel_name}</span>
              ) : null}
            </div>
          </div>
        )}

        {/* Navigation */}
        <nav className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto">
          {items.map((item) => {
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200 ${
                  active
                    ? 'bg-emerald-500/15 text-[#34D399] border border-emerald-500/35 shadow-sm shadow-emerald-950/30'
                    : 'text-[#9CA3AF] hover:bg-[#1B2633] hover:text-[#F9FAFB] border border-transparent'
                }`}
              >
                {item.icon}
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* IST Clock + Sign Out */}
        <div className="p-4 border-t border-[#263442] space-y-3">
          <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#151D27] border border-[#263442] text-xs">
            <span className="flex items-center gap-1.5 text-[#9CA3AF] font-medium">
              <Clock className="w-3.5 h-3.5 text-[#10B981]" />
              IST
            </span>
            <span className="font-mono font-semibold text-[#F9FAFB]">{istClock}</span>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-red-400 hover:bg-red-500/10 border border-transparent hover:border-red-500/25 transition-all"
          >
            <LogOut className="w-4 h-4" />
            {user ? 'Sign Out' : 'Login Page'}
          </button>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="md:hidden sticky top-0 z-30 bg-[#111820]/95 backdrop-blur-md border-b border-[#263442] px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#10B981] to-[#34D399] flex items-center justify-center">
            <UtensilsCrossed className="w-4 h-4 text-slate-950" strokeWidth={2.3} />
          </div>
          <div>
            <p className="font-extrabold text-[#F9FAFB] text-sm leading-none">Fastavel</p>
            <p className="text-[10px] font-mono text-[#9CA3AF] mt-0.5">{istClock} IST</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {user?.food_category && <FoodCategoryBadge category={user.food_category} size="sm" />}
          <button
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="p-2 rounded-xl bg-[#1B2633] border border-[#263442] text-[#F9FAFB] hover:bg-[#223041] transition-colors"
            aria-label="Toggle Menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="md:hidden fixed inset-0 z-40 bg-[#0B0F14]/80 backdrop-blur-sm"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-72 bg-[#111820] border-r border-[#263442] h-full p-5 flex flex-col justify-between shadow-2xl animate-pop-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <div className="flex items-center justify-between mb-5">
                <span className="font-extrabold text-[#F9FAFB]">Fastavel Menu</span>
                <button
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 rounded-lg bg-[#1B2633] border border-[#263442] text-[#9CA3AF] hover:text-[#F9FAFB]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {user && (
                <div className="p-3.5 rounded-xl bg-[#151D27] border border-[#263442] mb-4">
                  <p className="font-bold text-[#F9FAFB] text-sm">{user.name}</p>
                  <p className="text-xs font-mono text-[#9CA3AF]">{user.username}</p>
                </div>
              )}
              <nav className="space-y-1.5">
                {items.map((item) => {
                  const active = location.pathname === item.to;
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      onClick={() => setMobileMenuOpen(false)}
                      className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                        active
                          ? 'bg-emerald-500/15 text-[#34D399] border border-emerald-500/35'
                          : 'text-[#9CA3AF] hover:bg-[#1B2633] hover:text-[#F9FAFB]'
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
              className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-red-400 bg-red-500/10 border border-red-500/25"
            >
              <LogOut className="w-4 h-4" />
              {user ? 'Sign Out' : 'Login Page'}
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 pb-24 md:pb-8">
        <div className="max-w-6xl mx-auto p-4 sm:p-6 lg:p-8">{children}</div>
      </main>

      {/* Mobile Thumb-Friendly Bottom Bar for Student & Food Server */}
      {effectiveRole && effectiveRole !== 'ADMIN' && (
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[#111820]/95 backdrop-blur-md border-t border-[#263442] px-3 py-1.5 flex items-center justify-around">
          {items.map((item) => {
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex flex-col items-center gap-1 px-4 py-1.5 rounded-xl text-[11px] font-semibold transition-colors ${
                  active ? 'text-[#34D399] bg-emerald-500/15' : 'text-[#9CA3AF] hover:text-[#F9FAFB]'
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
