import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useAuth } from '../contexts/AuthContext';
import { authService } from '../services';
import { AlertCircle, Eye, EyeOff, UtensilsCrossed } from 'lucide-react';

const schema = z.object({
  username: z.string().min(1, 'Username is required'),
  password: z.string().min(1, 'Password is required'),
  loginType: z.enum(['student', 'server', 'admin']),
});

type LoginForm = z.infer<typeof schema>;

const roleConfig = {
  student: { label: 'Student Portal', color: 'green', placeholder: 'Student ID (e.g. 23IT101)' },
  server: { label: 'Mess Server Portal', color: 'blue', placeholder: 'Server username' },
  admin: { label: 'Admin Portal', color: 'purple', placeholder: 'Admin username / email' },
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
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({
    resolver: zodResolver(schema),
    defaultValues: { loginType: 'student' },
  });

  const loginType = watch('loginType');
  const config = roleConfig[loginType];

  const onSubmit = async (data: LoginForm) => {
    setServerError('');
    try {
      const loginFn =
        data.loginType === 'student'
          ? authService.studentLogin
          : data.loginType === 'server'
          ? authService.serverLogin
          : authService.adminLogin;

      const res = await loginFn(data.username, data.password);
      const tokens = res.data.data;
      await login(tokens);

      const redirects: Record<string, string> = {
        STUDENT: '/student/dashboard',
        MESS_SERVER: '/server/dashboard',
        ADMIN: '/admin/dashboard',
      };
      navigate(redirects[tokens.role] || '/');
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setServerError(e?.response?.data?.error?.message || 'Login failed. Please try again.');
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-green-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-green-600 mb-4">
            <UtensilsCrossed className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-3xl font-bold text-slate-900">Smart Mess</h1>
          <p className="text-slate-500 mt-1">Hostel Meal Authentication System</p>
        </div>

        {/* Card */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8">
          {/* Portal Selector */}
          <div className="flex rounded-xl bg-slate-100 p-1 mb-6 gap-1">
            {(['student', 'server', 'admin'] as const).map((type) => (
              <label key={type} className="flex-1 cursor-pointer">
                <input {...register('loginType')} type="radio" value={type} className="sr-only" />
                <span
                  className={`block text-center py-2 px-1 rounded-lg text-xs font-medium transition-all ${
                    loginType === type
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  {type === 'student' ? 'Student' : type === 'server' ? 'Server' : 'Admin'}
                </span>
              </label>
            ))}
          </div>

          <div className="mb-5">
            <h2 className="text-lg font-semibold text-slate-800">{config.label}</h2>
          </div>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {/* Username */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Username</label>
              <input
                {...register('username')}
                type="text"
                placeholder={config.placeholder}
                autoComplete="username"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent transition"
              />
              {errors.username && <p className="text-red-500 text-xs mt-1">{errors.username.message}</p>}
            </div>

            {/* Password */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Password</label>
              <div className="relative">
                <input
                  {...register('password')}
                  type={showPass ? 'text' : 'password'}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  className="w-full px-4 py-2.5 pr-12 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPass(!showPass)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {errors.password && <p className="text-red-500 text-xs mt-1">{errors.password.message}</p>}
            </div>

            {/* Error */}
            {serverError && (
              <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200">
                <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0" />
                <p className="text-red-600 text-sm">{serverError}</p>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3 px-4 rounded-xl bg-green-600 hover:bg-green-700 disabled:bg-green-300 text-white font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2"
            >
              {isSubmitting ? (
                <span className="flex items-center justify-center gap-2">
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
                  Signing in...
                </span>
              ) : (
                'Sign In'
              )}
            </button>
          </form>
        </div>

        {/* Dev hint */}
        <p className="text-center text-xs text-slate-400 mt-4">
          Dev: 23IT101 / Student@1234 &nbsp;|&nbsp; server01 / Server@1234 &nbsp;|&nbsp; admin@mess.local / Admin@1234
        </p>
      </div>
    </div>
  );
};

export default LoginPage;
