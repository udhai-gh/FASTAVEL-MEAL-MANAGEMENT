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
  const isLightWeeklyMenu = location.pathname === '/student/weekly-menu';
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
    <div
      className={`min-h-screen flex flex-col md:flex-row ${
        isLightWeeklyMenu ? 'bg-[#F6F5F0] text-[#172B25]' : 'bg-[#101916] text-[#F2F6F3]'
      }`}
    >
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden md:flex flex-col flex-shrink-0 sticky top-0 h-screen border-r transition-[width] duration-200 ${
          isLightWeeklyMenu
            ? 'bg-white text-[#172B25] border-[#E5E7E4]'
            : 'bg-[#0B120F] text-[#F2F6F3] border-[#2B3B32]'
        } ${sidebarCollapsed ? 'w-[72px]' : 'w-64'}`}
      >
        {/* Brand Header */}
        <div
          className={`h-14 border-b flex items-center ${
            isLightWeeklyMenu ? 'border-[#E5E7E4]' : 'border-[#2B3B32]'
          } ${sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4'}`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-[10px] border flex items-center justify-center shrink-0 ${
                isLightWeeklyMenu
                  ? 'bg-[#173D30] border-[#173D30] text-white'
                  : 'bg-[#173D30] border-[#75E0B0]/30 text-[#75E0B0]'
              }`}
            >
              <UtensilsCrossed className="w-4 h-4" strokeWidth={2.2} />
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <span
                  className={`font-semibold tracking-tight text-sm block leading-tight truncate ${
                    isLightWeeklyMenu ? 'text-[#172B25]' : 'text-[#F2F6F3]'
                  }`}
                >
                  Fastavel
                </span>
              </div>
            )}
          </div>
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              className={`p-1.5 rounded-lg transition-colors ${
                isLightWeeklyMenu
                  ? 'text-[#64746E] hover:text-[#172B25] hover:bg-[#F6F5F0]'
                  : 'text-[#A1B0A7] hover:text-[#F2F6F3] hover:bg-[#17231E]'
              }`}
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
              className={`w-full flex items-center justify-center p-2 mb-2 rounded-lg transition-colors ${
                isLightWeeklyMenu
                  ? 'text-[#64746E] hover:text-[#172B25] hover:bg-[#F6F5F0]'
                  : 'text-[#A1B0A7] hover:text-[#F2F6F3] hover:bg-[#17231E]'
              }`}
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
                    ? isLightWeeklyMenu
                      ? 'bg-[#E8F3EE] text-[#173D30] border border-[#1F6E50]/25 font-semibold'
                      : 'bg-[#173D30] text-[#75E0B0] border border-[#75E0B0]/30 font-semibold'
                    : isLightWeeklyMenu
                    ? 'text-[#64746E] hover:bg-[#F6F5F0] hover:text-[#172B25] border border-transparent'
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
        <div className={`p-3 border-t space-y-2 ${isLightWeeklyMenu ? 'border-[#E5E7E4]' : 'border-[#2B3B32]'}`}>
          {!sidebarCollapsed && (user || isServerRoute) && (
            <div
              className={`px-3 py-2.5 rounded-[10px] border ${
                isLightWeeklyMenu
                  ? 'bg-[#F6F5F0] border-[#E5E7E4]'
                  : 'bg-[#17231E] border-[#2B3B32]'
              }`}
            >
              <div className="flex items-center gap-2">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    isLightWeeklyMenu ? 'bg-[#1F6E50]' : portalMeta.dot
                  }`}
                />
                <p
                  className={`text-xs font-medium truncate ${
                    isLightWeeklyMenu ? 'text-[#172B25]' : 'text-[#F2F6F3]'
                  }`}
                >
                  {isServerRoute && user?.role !== 'FOOD_SERVER'
                    ? 'Food Server Portal'
                    : user?.name || 'Food Server Portal'}
                </p>
              </div>
              <p
                className={`text-[11px] font-mono truncate mt-0.5 pl-4 ${
                  isLightWeeklyMenu ? 'text-[#64746E]' : 'text-[#A1B0A7]'
                }`}
              >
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
            className={`w-full flex items-center gap-2.5 rounded-[10px] text-[13px] font-medium transition-colors ${
              isLightWeeklyMenu
                ? 'text-[#B45309] hover:bg-[#FEF3C7]/60 hover:text-[#92400E]'
                : 'text-[#E6AD62] hover:bg-[#17231E] hover:text-[#F2F6F3]'
            } ${sidebarCollapsed ? 'justify-center px-2 py-2.5' : 'px-3 py-2'}`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!sidebarCollapsed && <span>{user ? 'Sign Out' : 'Login Page'}</span>}
          </button>
        </div>
      </aside>

      {/* Right Column: Top Bar + Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Navigation Bar */}
        <header
          className={`sticky top-0 z-30 h-14 backdrop-blur-sm border-b px-4 sm:px-6 flex items-center justify-between gap-4 ${
            isLightWeeklyMenu
              ? 'bg-white/95 border-[#E5E7E4]'
              : 'bg-[#0B120F]/95 border-[#2B3B32]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className={`md:hidden p-1.5 rounded-lg border ${
                isLightWeeklyMenu
                  ? 'border-[#E5E7E4] bg-[#F6F5F0] text-[#172B25] hover:bg-[#ECEEEB]'
                  : 'border-[#2B3B32] bg-[#17231E] text-[#F2F6F3] hover:bg-[#1D2D25]'
              }`}
              aria-label="Toggle Menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

            {/* Page Title */}
            <nav aria-label="Breadcrumb" className="flex items-center text-sm min-w-0">
              <span
                className={`font-semibold truncate ${
                  isLightWeeklyMenu ? 'text-[#172B25]' : 'text-[#F2F6F3]'
                }`}
              >
                {currentPageLabel}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {user?.catering_name && user.role !== 'SUPER_ADMIN' && (
              <span
                className={`hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium max-w-[210px] truncate ${
                  isLightWeeklyMenu
                    ? 'bg-[#E8F3EE] text-[#173D30] border-[#1F6E50]/20'
                    : 'bg-[#173D30] text-[#75E0B0] border-[#75E0B0]/25'
                }`}
              >
                <Building2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{user.catering_name}</span>
              </span>
            )}
            {user?.food_category && !isServerRoute && (
              <FoodCategoryBadge
                category={user.food_category}
                size="sm"
                variant={isLightWeeklyMenu ? 'light' : 'dark'}
              />
            )}
            <div
              className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs ${
                isLightWeeklyMenu
                  ? 'bg-[#F6F5F0] border-[#E5E7E4] text-[#64746E]'
                  : 'bg-[#17231E] border-[#2B3B32] text-[#A1B0A7]'
              }`}
            >
              <Clock className={`w-3.5 h-3.5 ${isLightWeeklyMenu ? 'text-[#1F6E50]' : 'text-[#75E0B0]'}`} />
              <span
                className={`font-mono font-medium tabular-nums ${
                  isLightWeeklyMenu ? 'text-[#172B25]' : 'text-[#F2F6F3]'
                }`}
              >
                {istClock}
              </span>
              <span className={`text-[10px] ${isLightWeeklyMenu ? 'text-[#64746E]' : 'text-[#A1B0A7]'}`}>IST</span>
            </div>
            <div
              className={`hidden sm:flex items-center pl-2 border-l ${
                isLightWeeklyMenu ? 'border-[#E5E7E4]' : 'border-[#2B3B32]'
              }`}
            >
              {isLightWeeklyMenu && user ? (
                <Link
                  to="/student/profile"
                  className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-[#F6F5F0] transition-colors"
                  title={user.name}
                >
                  <span className="w-7 h-7 rounded-full bg-[#173D30] text-white text-xs font-semibold flex items-center justify-center">
                    {(user.name || user.username || 'S').charAt(0).toUpperCase()}
                  </span>
                  <span className="text-xs font-medium text-[#172B25] max-w-[110px] truncate hidden xl:inline">
                    {user.name}
                  </span>
                </Link>
              ) : (
                <span className={`px-2.5 py-0.5 rounded-md border text-[11px] font-medium ${portalMeta.badge}`}>
                  {portalMeta.label}
                </span>
              )}
            </div>
          </div>
        </header>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div
            className={`md:hidden fixed inset-0 z-40 backdrop-blur-[2px] ${
              isLightWeeklyMenu ? 'bg-[#172B25]/40' : 'bg-[#0B120F]/80'
            }`}
            onClick={() => setMobileMenuOpen(false)}
          >
            <div
              className={`w-72 border-r h-full p-4 flex flex-col justify-between shadow-2xl ${
                isLightWeeklyMenu
                  ? 'bg-white border-[#E5E7E4] text-[#172B25]'
                  : 'bg-[#0B120F] border-[#2B3B32] text-[#F2F6F3]'
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              <div>
                <div
                  className={`flex items-center justify-between pb-4 mb-4 border-b ${
                    isLightWeeklyMenu ? 'border-[#E5E7E4]' : 'border-[#2B3B32]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-8 h-8 rounded-[10px] border flex items-center justify-center ${
                        isLightWeeklyMenu
                          ? 'bg-[#173D30] border-[#173D30] text-white'
                          : 'bg-[#173D30] border-[#75E0B0]/30 text-[#75E0B0]'
                      }`}
                    >
                      <UtensilsCrossed className="w-4 h-4" />
                    </div>
                    <span className={`font-semibold text-sm ${isLightWeeklyMenu ? 'text-[#172B25]' : 'text-[#F2F6F3]'}`}>
                      Fastavel
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    className={`p-1.5 rounded-lg ${
                      isLightWeeklyMenu
                        ? 'text-[#64746E] hover:text-[#172B25] hover:bg-[#F6F5F0]'
                        : 'text-[#A1B0A7] hover:text-[#F2F6F3] hover:bg-[#17231E]'
                    }`}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {user && (
                  <div
                    className={`p-3 rounded-[10px] border mb-3 ${
                      isLightWeeklyMenu
                        ? 'bg-[#F6F5F0] border-[#E5E7E4]'
                        : 'bg-[#17231E] border-[#2B3B32]'
                    }`}
                  >
                    <p className={`font-medium text-sm truncate ${isLightWeeklyMenu ? 'text-[#172B25]' : 'text-[#F2F6F3]'}`}>
                      {user.name}
                    </p>
                    <p className={`text-xs font-mono truncate ${isLightWeeklyMenu ? 'text-[#64746E]' : 'text-[#A1B0A7]'}`}>
                      {user.username}
                    </p>
                    {user.catering_name && (
                      <p className={`text-[11px] mt-1 truncate ${isLightWeeklyMenu ? 'text-[#1F6E50]' : 'text-[#75E0B0]'}`}>
                        {user.catering_name}
                      </p>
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
                            ? isLightWeeklyMenu
                              ? 'bg-[#E8F3EE] text-[#173D30] border border-[#1F6E50]/25 font-semibold'
                              : 'bg-[#173D30] text-[#75E0B0] border border-[#75E0B0]/30 font-semibold'
                            : isLightWeeklyMenu
                            ? 'text-[#64746E] hover:bg-[#F6F5F0] hover:text-[#172B25]'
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
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] text-sm font-medium ${
                  isLightWeeklyMenu
                    ? 'text-[#B45309] hover:bg-[#FEF3C7]/60'
                    : 'text-[#E6AD62] hover:bg-[#17231E]'
                }`}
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
        <nav
          className={`md:hidden fixed bottom-0 inset-x-0 z-30 backdrop-blur-sm border-t px-2 py-1.5 flex items-center justify-around ${
            isLightWeeklyMenu
              ? 'bg-white/95 border-[#E5E7E4]'
              : 'bg-[#0B120F]/95 border-[#2B3B32]'
          }`}
        >
          {items.map((item) => {
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                  active
                    ? isLightWeeklyMenu
                      ? 'text-[#173D30] bg-[#E8F3EE]'
                      : 'text-[#75E0B0] bg-[#173D30]'
                    : isLightWeeklyMenu
                    ? 'text-[#64746E] hover:text-[#172B25]'
                    : 'text-[#A1B0A7] hover:text-[#F2F6F3]'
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
