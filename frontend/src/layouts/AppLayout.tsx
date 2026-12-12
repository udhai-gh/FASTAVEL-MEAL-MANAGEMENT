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
    badge: 'bg-[#D18B58]/15 text-[#9B5929] border-[#D18B58]/40',
    dot: 'bg-[#D18B58]',
  },
  ADMIN: {
    label: 'Catering Admin',
    badge: 'bg-[#A9BDAA]/30 text-[#142D25] border-[#A9BDAA]',
    dot: 'bg-[#142D25]',
  },
  STUDENT: {
    label: 'Student Portal',
    badge: 'bg-[#F7F5EF] text-[#252B29] border-[#D4CFC3]',
    dot: 'bg-[#A9BDAA]',
  },
  FOOD_SERVER: {
    label: 'Food Server',
    badge: 'bg-[#D18B58]/15 text-[#9B5929] border-[#D18B58]/40',
    dot: 'bg-[#D18B58]',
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
    : { label: 'Fastavel', badge: 'bg-[#F7F5EF] text-[#252B29] border-[#D4CFC3]', dot: 'bg-[#142D25]' };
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
    <div className="min-h-screen bg-[#F7F5EF] text-[#252B29] flex flex-col md:flex-row">
      {/* Desktop Collapsible Sidebar (Deep Emerald #142D25) */}
      <aside
        className={`hidden md:flex flex-col flex-shrink-0 sticky top-0 h-screen bg-[#142D25] text-white border-r border-[#0E211B] transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {/* Brand Header */}
        <div
          className={`h-14 border-b border-white/10 flex items-center ${
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#F7F5EF] text-[#142D25] flex items-center justify-center shrink-0">
              <UtensilsCrossed className="w-4 h-4" strokeWidth={2.2} />
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <span className="font-semibold text-white tracking-tight text-sm block leading-tight truncate">
                  Fastavel
                </span>
                <span className="text-[10px] text-[#A9BDAA] block leading-tight truncate">
                  Culinary Operations
                </span>
              </div>
            )}
          </div>
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              className="p-1.5 rounded-md text-[#A9BDAA] hover:text-white hover:bg-white/10 transition-colors"
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-2.5 py-3.5 space-y-0.5 overflow-y-auto">
          {sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              className="w-full flex items-center justify-center p-2 mb-2 rounded-lg text-[#A9BDAA] hover:text-white hover:bg-white/10 transition-colors"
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
                className={`flex items-center gap-2.5 rounded-lg text-[13px] font-medium transition-all duration-150 ${
                  sidebarCollapsed ? 'justify-center px-2 py-2.5' : 'px-3 py-2'
                } ${
                  active
                    ? 'bg-[#F7F5EF] text-[#142D25] font-semibold shadow-sm'
                    : 'text-[#DCE5DF] hover:bg-white/10 hover:text-white'
                }`}
              >
                {item.icon}
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        {/* Sidebar Footer: Account & Sign Out */}
        <div className="p-3 border-t border-white/10 space-y-2">
          {!sidebarCollapsed && (user || isServerRoute) && (
            <div className="px-3 py-2.5 rounded-lg bg-white/[0.06] border border-white/10">
              <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full shrink-0 ${portalMeta.dot}`} />
                <p className="text-xs font-medium text-white truncate">
                  {isServerRoute && user?.role !== 'FOOD_SERVER'
                    ? 'Food Server Portal'
                    : user?.name || 'Food Server Portal'}
                </p>
              </div>
              <p className="text-[11px] font-mono text-[#A9BDAA] truncate mt-0.5 pl-4">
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
            className={`w-full flex items-center gap-2.5 rounded-lg text-[13px] font-medium text-[#E8B894] hover:bg-white/10 hover:text-white transition-colors ${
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
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-[#E6E3DA] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden p-1.5 rounded-lg border border-[#D4CFC3] text-[#252B29] hover:bg-[#F7F5EF]"
              aria-label="Toggle Menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

            {/* Breadcrumbs */}
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm min-w-0">
              <span className="text-[#5C6461] font-medium truncate hidden sm:inline">
                {portalMeta.label}
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-[#828A86] shrink-0 hidden sm:inline" />
              <span className="font-semibold text-[#252B29] truncate">{currentPageLabel}</span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {user?.catering_name && user.role !== 'SUPER_ADMIN' && (
              <span className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#A9BDAA]/25 text-[#142D25] border border-[#A9BDAA]/60 text-xs font-medium max-w-[210px] truncate">
                <Building2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{user.catering_name}</span>
              </span>
            )}
            {user?.food_category && !isServerRoute && (
              <FoodCategoryBadge category={user.food_category} size="sm" />
            )}
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#F7F5EF] border border-[#E6E3DA] text-xs text-[#5C6461]">
              <Clock className="w-3.5 h-3.5 text-[#142D25]" />
              <span className="font-mono font-medium text-[#252B29] tabular-nums">{istClock}</span>
              <span className="text-[10px] text-[#828A86]">IST</span>
            </div>
            <div className="hidden sm:flex items-center pl-2 border-l border-[#E6E3DA]">
              <span className={`px-2.5 py-0.5 rounded-md border text-[11px] font-medium ${portalMeta.badge}`}>
                {portalMeta.label}
              </span>
            </div>
          </div>
        </header>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div
            className="md:hidden fixed inset-0 z-40 bg-[#142D25]/45 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          >
            <div
              className="w-72 bg-[#142D25] text-white h-full p-4 flex flex-col justify-between shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div>
                <div className="flex items-center justify-between pb-4 mb-4 border-b border-white/10">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-[#F7F5EF] text-[#142D25] flex items-center justify-center">
                      <UtensilsCrossed className="w-4 h-4" />
                    </div>
                    <span className="font-semibold text-white text-sm">Fastavel</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    className="p-1.5 rounded-lg text-[#A9BDAA] hover:text-white hover:bg-white/10"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {user && (
                  <div className="p-3 rounded-lg bg-white/[0.06] border border-white/10 mb-3">
                    <p className="font-medium text-white text-sm truncate">{user.name}</p>
                    <p className="text-xs font-mono text-[#A9BDAA] truncate">{user.username}</p>
                    {user.catering_name && (
                      <p className="text-[11px] text-[#F7F5EF] mt-1 truncate">{user.catering_name}</p>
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
                        className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                          active
                            ? 'bg-[#F7F5EF] text-[#142D25] font-semibold'
                            : 'text-[#DCE5DF] hover:bg-white/10 hover:text-white'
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
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium text-[#E8B894] hover:bg-white/10"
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
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#E6E3DA] px-2 py-1.5 flex items-center justify-around">
          {items.map((item) => {
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                  active ? 'text-[#142D25] bg-[#A9BDAA]/30' : 'text-[#5C6461] hover:text-[#252B29]'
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
