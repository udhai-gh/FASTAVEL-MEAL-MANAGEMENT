import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useAuth } from '../contexts/AuthContext';
import { authService } from '../services';
import {
  AlertCircle,
  ChefHat,
  Eye,
  EyeOff,
  GraduationCap,
  ShieldCheck,
  Sparkles,
  UtensilsCrossed,
} from 'lucide-react';

const schema = z.object({
  username: z.string().min(1, 'Please enter your ID or username'),
  password: z.string().min(1, 'Password is required'),
  portal: z.enum(['student', 'server', 'admin']),
});

type LoginForm = z.infer<typeof schema>;

const portalMeta = {
  student: {
    label: 'Student',
    title: 'Student Portal',
    subtitle: 'Access your daily meal slots & QR passes',
    usernameLabel: 'Student ID',
    placeholder: 'e.g. 23IT101',
    icon: <GraduationCap className="w-4 h-4" />,
    accent: 'from-emerald-500 to-teal-600',
    ring: 'focus:ring-emerald-500',
    btn: 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/20',
    demoUser: '23IT101',
    demoPass: 'Student@1234',
  },
  server: {
    label: 'Food Server',
    title: 'Food Server Portal',
    subtitle: 'Scan QR passes & track live meal counts',
    usernameLabel: 'Server Code',
    placeholder: 'e.g. server01',
    icon: <ChefHat className="w-4 h-4" />,
    accent: 'from-blue-600 to-indigo-600',
    ring: 'focus:ring-blue-500',
    btn: 'bg-blue-600 hover:bg-blue-700 shadow-blue-600/20',
    demoUser: 'server01',
    demoPass: 'Server@1234',
  },
  admin: {
    label: 'Admin',
    title: 'Admin Console',
    subtitle: 'Manage timings, Veg/Non-Veg menus & students',
    usernameLabel: 'Admin Email / Username',
    placeholder: 'admin@fastavel.edu',
    icon: <ShieldCheck className="w-4 h-4" />,
    accent: 'from-violet-600 to-purple-700',
    ring: 'focus:ring-violet-500',
    btn: 'bg-violet-600 hover:bg-violet-700 shadow-violet-600/20',
    demoUser: 'admin@fastavel.edu',
    demoPass: 'Admin@1234',
  },
};

const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [showPass, setShowPass] = useState(false);
  const [serverError, setServerError] = useState('');

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({
    resolver: zodResolver(schema),
    defaultValues: { portal: 'student', username: '', password: '' },
  });

  const portal = watch('portal');
  const meta = portalMeta[portal];

  const fillDemo = () => {
    setValue('username', meta.demoUser);
    setValue('password', meta.demoPass);
    setServerError('');
  };

  const onSubmit = async (data: LoginForm) => {
    setServerError('');
    try {
      const fn =
        data.portal === 'student'
          ? authService.studentLogin
          : data.portal === 'server'
          ? authService.serverLogin
          : authService.adminLogin;

      const res = await fn(data.username, data.password);
      const tokens = res.data.data;
      await login(tokens);

      const redirects: Record<string, string> = {
        STUDENT: '/student/dashboard',
        FOOD_SERVER: '/server/dashboard',
        ADMIN: '/admin/dashboard',
      };
      navigate(redirects[tokens.role] || '/');
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setServerError(e?.response?.data?.error?.message || 'Sign in failed. Please check your credentials.');
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-emerald-50/40 to-teal-50/50 flex items-center justify-center p-4">
      <div className="w-full max-w-md animate-pop-in">
        {/* Brand Header */}
        <div className="text-center mb-7">
          <div className={`inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br ${meta.accent} shadow-lg mb-4 transition-all duration-300`}>
            <UtensilsCrossed className="w-7 h-7 text-white" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Fastavel Meal Management
          </h1>
          <p className="text-slate-500 text-sm mt-1">Smart Hostel Food Distribution & QR Verification</p>
        </div>

        {/* Auth Card */}
        <div className="bg-white rounded-3xl shadow-xl shadow-slate-200/60 border border-slate-200/80 p-6 sm:p-8">
          {/* Role Switcher */}
          <div className="grid grid-cols-3 rounded-2xl bg-slate-100 p-1 mb-6 gap-1">
            {(['student', 'server', 'admin'] as const).map((key) => {
              const active = portal === key;
              return (
                <label key={key} className="cursor-pointer">
                  <input {...register('portal')} type="radio" value={key} className="sr-only" />
                  <div
                    className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl text-xs font-bold transition-all ${
                      active
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {portalMeta[key].icon}
                    <span>{portalMeta[key].label}</span>
                  </div>
                </label>
              );
            })}
          </div>

          <div className="mb-5">
            <h2 className="text-lg font-bold text-slate-900">{meta.title}</h2>
            <p className="text-xs text-slate-500 mt-0.5">{meta.subtitle}</p>
          </div>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                {meta.usernameLabel}
              </label>
              <input
                {...register('username')}
                type="text"
                placeholder={meta.placeholder}
                autoComplete="username"
                className={`w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50/70 text-slate-900 placeholder-slate-400 text-sm font-medium focus:bg-white focus:outline-none focus:ring-2 ${meta.ring} focus:border-transparent transition`}
              />
              {errors.username && <p className="text-rose-500 text-xs mt-1">{errors.username.message}</p>}
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  {...register('password')}
                  type={showPass ? 'text' : 'password'}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  className={`w-full px-4 py-3 pr-11 rounded-xl border border-slate-200 bg-slate-50/70 text-slate-900 placeholder-slate-400 text-sm font-medium focus:bg-white focus:outline-none focus:ring-2 ${meta.ring} focus:border-transparent transition`}
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                  aria-label="Toggle password visibility"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {errors.password && <p className="text-rose-500 text-xs mt-1">{errors.password.message}</p>}
            </div>

            {serverError && (
              <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <span>{serverError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className={`w-full py-3.5 rounded-xl text-white font-bold text-sm shadow-lg transition-all disabled:opacity-60 flex items-center justify-center gap-2 ${meta.btn}`}
            >
              {isSubmitting ? (
                <>
                  <span className="w-4 h-4 rounded-full border-2 border-white/40 border-t-white animate-spin" />
                  Signing in...
                </>
              ) : (
                `Sign In as ${meta.label}`
              )}
            </button>
          </form>

          {/* Quick Demo Fill */}
          <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between gap-2">
            <div className="text-[11px] text-slate-500">
              Demo: <span className="font-mono font-semibold text-slate-700">{meta.demoUser}</span>
            </div>
            <button
              type="button"
              onClick={fillDemo}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold transition-colors"
            >
              <Sparkles className="w-3 h-3 text-emerald-600" />
              Fill Demo
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
