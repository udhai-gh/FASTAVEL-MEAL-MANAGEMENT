import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { FoodCategoryBadge } from '../components/FoodCategoryBadge';
import {
  Building2,
  CalendarClock,
  CalendarDays,
  ChevronRight,
  ClipboardList,
  Clock,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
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
    { to: '/super-admin/dashboard', label: 'Platform Overview', shortLabel: 'Overview', icon: <LayoutDashboard className="w-4 h-4 shrink-0" /> },
    { to: '/super-admin/caterings', label: 'Catering Companies', shortLabel: 'Caterings', icon: <Building2 className="w-4 h-4 shrink-0" /> },
    { to: '/super-admin/audits', label: 'Audit Logs', shortLabel: 'Audits', icon: <ShieldAlert className="w-4 h-4 shrink-0" /> },
    { to: '/super-admin/settings', label: 'Platform Settings', shortLabel: 'Settings', icon: <Settings className="w-4 h-4 shrink-0" /> },
  ],
  STUDENT: [
    { to: '/student/dashboard', label: 'Today’s Meals', shortLabel: 'Meals', icon: <LayoutDashboard className="w-4 h-4 shrink-0" /> },
    { to: '/student/weekly-menu', label: 'Weekly Mess Menu', shortLabel: 'Menu', icon: <CalendarDays className="w-4 h-4 shrink-0" /> },
    { to: '/student/history', label: 'Meal History', shortLabel: 'History', icon: <History className="w-4 h-4 shrink-0" /> },
    { to: '/student/profile', label: 'My Profile', shortLabel: 'Profile', icon: <User className="w-4 h-4 shrink-0" /> },
  ],
  FOOD_SERVER: [
    { to: '/server/dashboard', label: 'Live Counter', shortLabel: 'Counter', icon: <LayoutDashboard className="w-4 h-4 shrink-0" /> },
    { to: '/server/scanner', label: 'QR Scanner', shortLabel: 'Scan QR', icon: <ScanLine className="w-4 h-4 shrink-0" /> },
    { to: '/server/history', label: 'Recent Scans', shortLabel: 'History', icon: <History className="w-4 h-4 shrink-0" /> },
    { to: '/server/profile', label: 'Profile', shortLabel: 'Profile', icon: <User className="w-4 h-4 shrink-0" /> },
  ],
  ADMIN: [
    { to: '/admin/dashboard', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4 shrink-0" /> },
    { to: '/admin/weekly-menu', label: 'Weekly Mess Menu', icon: <UtensilsCrossed className="w-4 h-4 shrink-0" /> },
    { to: '/admin/meals', label: 'Meal Timings', icon: <CalendarClock className="w-4 h-4 shrink-0" /> },
    { to: '/admin/students', label: 'Students', icon: <Users className="w-4 h-4 shrink-0" /> },
    { to: '/admin/registrations', label: 'Registrations', icon: <UserPlus className="w-4 h-4 shrink-0" /> },
    { to: '/admin/servers', label: 'Food Servers', icon: <ShieldCheck className="w-4 h-4 shrink-0" /> },
    { to: '/admin/collections', label: 'Meal Collections', icon: <ClipboardList className="w-4 h-4 shrink-0" /> },
    { to: '/admin/rejected', label: 'Rejected & Audit', icon: <ShieldAlert className="w-4 h-4 shrink-0" /> },
    { to: '/admin/catering-profile', label: 'Catering Profile', icon: <Building2 className="w-4 h-4 shrink-0" /> },
  ],
};

const portalMetaByRole: Record<UserRole, { label: string; badge: string; dot: string }> = {
  SUPER_ADMIN: {
    label: 'Super Admin',
    badge: 'bg-[#E6AD62]/15 text-[#E6AD62] border-[#E6AD62]/35',
    dot: 'bg-[#E6AD62]',
  },
  ADMIN: {
    label: 'Catering Admin',
    badge: 'bg-[#173D30] text-[#75E0B0] border-[#75E0B0]/30',
    dot: 'bg-[#75E0B0]',
  },
  STUDENT: {
    label: 'Student Portal',
    badge: 'bg-[#1D2D25] text-[#A9C7B8] border-[#2B3B32]',
    dot: 'bg-[#75E0B0]',
  },
  FOOD_SERVER: {
    label: 'Food Server',
    badge: 'bg-[#E6AD62]/15 text-[#E6AD62] border-[#E6AD62]/35',
    dot: 'bg-[#E6AD62]',
  },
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
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const istClock = useKolkataClock();

  const isServerRoute = location.pathname.startsWith('/server');
  const effectiveRole: UserRole | undefined = isServerRoute ? 'FOOD_SERVER' : user?.role;
  const items = effectiveRole ? navByRole[effectiveRole] || [] : [];

  const activeItem = items.find((i) => location.pathname === i.to);
  const portalMeta = effectiveRole
    ? portalMetaByRole[effectiveRole]
    : { label: 'Fastavel', badge: 'bg-[#1D2D25] text-[#A9C7B8] border-[#2B3B32]', dot: 'bg-[#75E0B0]' };
  const currentPageLabel =
    activeItem?.label ||
    (location.pathname.includes('change-password') ? 'Change Password' : 'Dashboard');

  const handleLogout = () => {
    if (user) {
      logout();
    }
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-[#101916] text-[#F2F6F3] flex flex-col md:flex-row">
      {/* Desktop Collapsible Sidebar (#0B120F) */}
      <aside
        className={`hidden md:flex flex-col flex-shrink-0 sticky top-0 h-screen bg-[#0B120F] text-[#F2F6F3] border-r border-[#2B3B32] transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {/* Brand Header */}
        <div
          className={`h-14 border-b border-[#2B3B32] flex items-center ${
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-[10px] bg-[#173D30] border border-[#75E0B0]/30 text-[#75E0B0] flex items-center justify-center shrink-0">
              <UtensilsCrossed className="w-4 h-4" strokeWidth={2.2} />
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <span className="font-semibold text-[#F2F6F3] tracking-tight text-sm block leading-tight truncate">
                  Fastavel
                </span>
                <span className="text-[10px] text-[#A1B0A7] block leading-tight truncate">
                  Midnight Culinary SaaS
                </span>
              </div>
            )}
          </div>
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              className="p-1.5 rounded-lg text-[#A1B0A7] hover:text-[#F2F6F3] hover:bg-[#17231E] transition-colors"
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-2.5 py-3.5 space-y-1 overflow-y-auto">
          {sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              className="w-full flex items-center justify-center p-2 mb-2 rounded-lg text-[#A1B0A7] hover:text-[#F2F6F3] hover:bg-[#17231E] transition-colors"
              title="Expand sidebar"
              aria-label="Expand sidebar"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          )}
          {items.map((item) => {
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                title={sidebarCollapsed ? item.label : undefined}
                className={`flex items-center gap-2.5 rounded-[10px] text-[13px] font-medium transition-all duration-150 ${
                  sidebarCollapsed ? 'justify-center px-2 py-2.5' : 'px-3 py-2'
                } ${
                  active
                    ? 'bg-[#173D30] text-[#75E0B0] border border-[#75E0B0]/30 font-semibold'
                    : 'text-[#A1B0A7] hover:bg-[#17231E] hover:text-[#F2F6F3] border border-transparent'
                }`}
              >
                {item.icon}
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        {/* Sidebar Footer: Account & Sign Out */}
        <div className="p-3 border-t border-[#2B3B32] space-y-2">
          {!sidebarCollapsed && (user || isServerRoute) && (
            <div className="px-3 py-2.5 rounded-[10px] bg-[#17231E] border border-[#2B3B32]">
              <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full shrink-0 ${portalMeta.dot}`} />
                <p className="text-xs font-medium text-[#F2F6F3] truncate">
                  {isServerRoute && user?.role !== 'FOOD_SERVER'
                    ? 'Food Server Portal'
                    : user?.name || 'Food Server Portal'}
                </p>
              </div>
              <p className="text-[11px] font-mono text-[#A1B0A7] truncate mt-0.5 pl-4">
                {isServerRoute && user?.role !== 'FOOD_SERVER'
                  ? 'Direct Access'
                  : user?.username || 'Direct Access'}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={handleLogout}
            title={sidebarCollapsed ? (user ? 'Sign Out' : 'Login Page') : undefined}
            className={`w-full flex items-center gap-2.5 rounded-[10px] text-[13px] font-medium text-[#E6AD62] hover:bg-[#17231E] hover:text-[#F2F6F3] transition-colors ${
              sidebarCollapsed ? 'justify-center px-2 py-2.5' : 'px-3 py-2'
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!sidebarCollapsed && <span>{user ? 'Sign Out' : 'Login Page'}</span>}
          </button>
        </div>
      </aside>

      {/* Right Column: Top Bar + Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-30 h-14 bg-[#0B120F]/95 backdrop-blur-sm border-b border-[#2B3B32] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden p-1.5 rounded-lg border border-[#2B3B32] bg-[#17231E] text-[#F2F6F3] hover:bg-[#1D2D25]"
              aria-label="Toggle Menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

            {/* Breadcrumbs */}
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm min-w-0">
              <span className="text-[#A1B0A7] font-medium truncate hidden sm:inline">
                {portalMeta.label}
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-[#A1B0A7]/60 shrink-0 hidden sm:inline" />
              <span className="font-semibold text-[#F2F6F3] truncate">{currentPageLabel}</span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {user?.catering_name && user.role !== 'SUPER_ADMIN' && (
              <span className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#173D30] text-[#75E0B0] border border-[#75E0B0]/25 text-xs font-medium max-w-[210px] truncate">
                <Building2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{user.catering_name}</span>
              </span>
            )}
            {user?.food_category && !isServerRoute && (
              <FoodCategoryBadge category={user.food_category} size="sm" />
            )}
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#17231E] border border-[#2B3B32] text-xs text-[#A1B0A7]">
              <Clock className="w-3.5 h-3.5 text-[#75E0B0]" />
              <span className="font-mono font-medium text-[#F2F6F3] tabular-nums">{istClock}</span>
              <span className="text-[10px] text-[#A1B0A7]">IST</span>
            </div>
            <div className="hidden sm:flex items-center pl-2 border-l border-[#2B3B32]">
              <span className={`px-2.5 py-0.5 rounded-md border text-[11px] font-medium ${portalMeta.badge}`}>
                {portalMeta.label}
              </span>
            </div>
          </div>
        </header>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div
            className="md:hidden fixed inset-0 z-40 bg-[#0B120F]/80 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          >
            <div
              className="w-72 bg-[#0B120F] border-r border-[#2B3B32] text-[#F2F6F3] h-full p-4 flex flex-col justify-between shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div>
                <div className="flex items-center justify-between pb-4 mb-4 border-b border-[#2B3B32]">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-[10px] bg-[#173D30] border border-[#75E0B0]/30 text-[#75E0B0] flex items-center justify-center">
                      <UtensilsCrossed className="w-4 h-4" />
                    </div>
                    <span className="font-semibold text-[#F2F6F3] text-sm">Fastavel</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    className="p-1.5 rounded-lg text-[#A1B0A7] hover:text-[#F2F6F3] hover:bg-[#17231E]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {user && (
                  <div className="p-3 rounded-[10px] bg-[#17231E] border border-[#2B3B32] mb-3">
                    <p className="font-medium text-[#F2F6F3] text-sm truncate">{user.name}</p>
                    <p className="text-xs font-mono text-[#A1B0A7] truncate">{user.username}</p>
                    {user.catering_name && (
                      <p className="text-[11px] text-[#75E0B0] mt-1 truncate">{user.catering_name}</p>
                    )}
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
                        className={`flex items-center gap-3 px-3 py-2 rounded-[10px] text-sm font-medium transition-colors ${
                          active
                            ? 'bg-[#173D30] text-[#75E0B0] border border-[#75E0B0]/30 font-semibold'
                            : 'text-[#A1B0A7] hover:bg-[#17231E] hover:text-[#F2F6F3]'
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
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] text-sm font-medium text-[#E6AD62] hover:bg-[#17231E]"
              >
                <LogOut className="w-4 h-4" />
                {user ? 'Sign Out' : 'Login Page'}
              </button>
            </div>
          </div>
        )}

        {/* Main Content Area */}
        <main className="flex-1 min-w-0 pb-24 md:pb-10">
          <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8">{children}</div>
        </main>
      </div>

      {/* Mobile Bottom Bar for Student & Food Server */}
      {effectiveRole && effectiveRole !== 'ADMIN' && effectiveRole !== 'SUPER_ADMIN' && (
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[#0B120F]/95 backdrop-blur-sm border-t border-[#2B3B32] px-2 py-1.5 flex items-center justify-around">
          {items.map((item) => {
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                  active ? 'text-[#75E0B0] bg-[#173D30]' : 'text-[#A1B0A7] hover:text-[#F2F6F3]'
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
