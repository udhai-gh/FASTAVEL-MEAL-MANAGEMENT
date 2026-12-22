import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useAuth } from '../contexts/AuthContext';
import { FoodCategoryBadge } from '../components/FoodCategoryBadge';
import { PageTransition } from '../components/ui';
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
  MessageSquareWarning,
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
    { to: '/student/complaints', label: 'Complaints', shortLabel: 'Report', icon: <MessageSquareWarning className="w-4 h-4 shrink-0" /> },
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
    { to: '/admin/complaints', label: 'Complaints', icon: <MessageSquareWarning className="w-4 h-4 shrink-0" /> },
    { to: '/admin/rejected', label: 'Rejected & Audit', icon: <ShieldAlert className="w-4 h-4 shrink-0" /> },
    { to: '/admin/catering-profile', label: 'Catering Profile', icon: <Building2 className="w-4 h-4 shrink-0" /> },
  ],
};

const portalMetaByRole: Record<UserRole, { label: string; badge: string; dot: string }> = {
  SUPER_ADMIN: {
    label: 'Super Admin',
    badge: 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]',
    dot: 'bg-[#C47A3A]',
  },
  ADMIN: {
    label: 'Catering Admin',
    badge: 'bg-[#E8F3EE] text-[#173D30] border-[#C5DFD3]',
    dot: 'bg-[#1F6E50]',
  },
  STUDENT: {
    label: 'Student Portal',
    badge: 'bg-[#E8F3EE] text-[#173D30] border-[#C5DFD3]',
    dot: 'bg-[#1F6E50]',
  },
  FOOD_SERVER: {
    label: 'Food Server',
    badge: 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]',
    dot: 'bg-[#C47A3A]',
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
    : { label: 'Fastavel', badge: 'bg-[#FAF9F5] text-[#5F6E68] border-[#E5E7E4]', dot: 'bg-[#1F6E50]' };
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
    <div className="min-h-screen bg-[#F6F5F0] text-[#172B25] flex flex-col md:flex-row">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden md:flex flex-col flex-shrink-0 sticky top-0 h-screen bg-white text-[#172B25] border-r border-[#E5E7E4] transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {/* Brand Header */}
        <div
          className={`h-14 border-b border-[#E5E7E4] flex items-center ${
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-[10px] bg-[#173D30] text-white flex items-center justify-center shrink-0 shadow-sm">
              <UtensilsCrossed className="w-4 h-4" strokeWidth={2.2} />
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <span className="font-bold text-[#172B25] tracking-tight text-sm block leading-tight truncate font-display">
                  Fastavel
                </span>
              </div>
            )}
          </div>
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              className="p-1.5 rounded-lg text-[#5F6E68] hover:text-[#172B25] hover:bg-[#F6F5F0] transition-colors"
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
              className="w-full flex items-center justify-center p-2 mb-2 rounded-lg text-[#5F6E68] hover:text-[#172B25] hover:bg-[#F6F5F0] transition-colors"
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
                className={`relative flex items-center gap-2.5 rounded-[10px] text-[13px] font-medium transition-colors duration-150 ${
                  sidebarCollapsed ? 'justify-center px-2 py-2.5' : 'px-3 py-2'
                } ${
                  active
                    ? 'text-[#173D30] font-semibold'
                    : 'text-[#5F6E68] hover:bg-[#F6F5F0] hover:text-[#172B25]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="sidebar-active-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-[10px] bg-[#E8F3EE] border border-[#C5DFD3]"
                  />
                )}
                <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                  {item.icon}
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </span>
              </Link>
            );
          })}
        </nav>

        {/* Sidebar Footer: Account & Sign Out */}
        <div className="p-3 border-t border-[#E5E7E4] space-y-2">
          {!sidebarCollapsed && (user || isServerRoute) && (
            <div className="px-3 py-2.5 rounded-[10px] bg-[#FAF9F5] border border-[#E5E7E4]">
              <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full shrink-0 ${portalMeta.dot}`} />
                <p className="text-xs font-semibold text-[#172B25] truncate">
                  {isServerRoute && user?.role !== 'FOOD_SERVER'
                    ? 'Food Server Portal'
                    : user?.name || 'Food Server Portal'}
                </p>
              </div>
              <p className="text-[11px] font-mono text-[#5F6E68] truncate mt-0.5 pl-4">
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
            className={`w-full flex items-center gap-2.5 rounded-[10px] text-[13px] font-medium text-[#B45309] hover:bg-[#FEF3C7]/60 hover:text-[#92400E] transition-colors ${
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
        <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-sm border-b border-[#E5E7E4] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden p-1.5 rounded-lg border border-[#E5E7E4] bg-[#F6F5F0] text-[#172B25] hover:bg-[#ECEEEB]"
              aria-label="Toggle Menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center text-sm min-w-0">
              <span className="font-semibold text-[#172B25] truncate font-display">{currentPageLabel}</span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {user?.catering_name && user.role !== 'SUPER_ADMIN' && (
              <span className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#E8F3EE] text-[#173D30] border border-[#C5DFD3] text-xs font-medium max-w-[210px] truncate">
                <Building2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{user.catering_name}</span>
              </span>
            )}
            {user?.food_category && !isServerRoute && (
              <FoodCategoryBadge category={user.food_category} size="sm" variant="light" />
            )}
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#FAF9F5] border border-[#E5E7E4] text-xs text-[#5F6E68]">
              <Clock className="w-3.5 h-3.5 text-[#1F6E50]" />
              <span className="font-mono font-medium text-[#172B25] tabular-nums">{istClock}</span>
              <span className="text-[10px] text-[#5F6E68]">IST</span>
            </div>
            <div className="hidden sm:flex items-center pl-2 border-l border-[#E5E7E4]">
              <span className={`px-2.5 py-0.5 rounded-md border text-[11px] font-medium ${portalMeta.badge}`}>
                {portalMeta.label}
              </span>
            </div>
          </div>
        </header>

        {/* Mobile Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="md:hidden fixed inset-0 z-40 bg-[#172B25]/40 backdrop-blur-[2px]"
              onClick={() => setMobileMenuOpen(false)}
            >
              <motion.div
                initial={{ x: -280 }}
                animate={{ x: 0 }}
                exit={{ x: -280 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="w-72 bg-white border-r border-[#E5E7E4] text-[#172B25] h-full p-4 flex flex-col justify-between shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div>
                  <div className="flex items-center justify-between pb-4 mb-4 border-b border-[#E5E7E4]">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-[10px] bg-[#173D30] text-white flex items-center justify-center">
                        <UtensilsCrossed className="w-4 h-4" />
                      </div>
                      <span className="font-bold text-[#172B25] text-sm font-display">Fastavel</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-1.5 rounded-lg text-[#5F6E68] hover:text-[#172B25] hover:bg-[#F6F5F0]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  {user && (
                    <div className="p-3 rounded-[10px] bg-[#FAF9F5] border border-[#E5E7E4] mb-3">
                      <p className="font-semibold text-[#172B25] text-sm truncate">{user.name}</p>
                      <p className="text-xs font-mono text-[#5F6E68] truncate">{user.username}</p>
                      {user.catering_name && (
                        <p className="text-[11px] text-[#1F6E50] font-medium mt-1 truncate">{user.catering_name}</p>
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
                              ? 'bg-[#E8F3EE] text-[#173D30] border border-[#C5DFD3] font-semibold'
                              : 'text-[#5F6E68] hover:bg-[#F6F5F0] hover:text-[#172B25]'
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
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] text-sm font-medium text-[#B45309] hover:bg-[#FEF3C7]/60"
                >
                  <LogOut className="w-4 h-4" />
                  {user ? 'Sign Out' : 'Login Page'}
                </button>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Main Content Area */}
        <main className="flex-1 min-w-0 pb-24 md:pb-10">
          <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8">
            <PageTransition key={location.pathname}>{children}</PageTransition>
          </div>
        </main>
      </div>

      {/* Mobile Bottom Bar for Student & Food Server */}
      {effectiveRole && effectiveRole !== 'ADMIN' && effectiveRole !== 'SUPER_ADMIN' && (
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-sm border-t border-[#E5E7E4] px-2 py-1.5 flex items-center justify-around shadow-[0_-2px_10px_rgba(23,43,37,0.05)]">
          {items.map((item) => {
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                  active ? 'text-[#173D30] bg-[#E8F3EE] font-semibold' : 'text-[#5F6E68] hover:text-[#172B25]'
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
