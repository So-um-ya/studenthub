import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/useAuth';

const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  rememberMe: z.boolean().optional(),
});

type LoginInputs = z.infer<typeof loginSchema>;

export default function Login() {
  const [error, setError] = useState<string | null>(null);
  const { login } = useAuth();
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInputs>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (data: LoginInputs) => {
    try {
      setError(null);
      await login(data.email, data.password, data.rememberMe);
      navigate('/');
    } catch {
      setError('Invalid email or password');
    }
  };

  return (
    <div className="sh-page">
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="sh-card w-full max-w-md space-y-6">
          <div className="space-y-1">
            <Link to="/" className="text-sm font-semibold" style={{ color: 'var(--color-muted)' }}>
              ← Back to StudentHub
            </Link>
            <h1 className="text-2xl font-bold">Sign in</h1>
          </div>
          {error && (
            <p className="text-sm font-medium" style={{ color: 'var(--color-error)' }}>
              {error}
            </p>
          )}
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-sm font-semibold mb-1.5">
                Email
              </label>
              <input id="login-email" {...register('email')} type="email" className="sh-input" />
              {errors.email && (
                <p className="text-xs mt-1" style={{ color: 'var(--color-error)' }}>
                  {errors.email.message}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="login-password" className="block text-sm font-semibold mb-1.5">
                Password
              </label>
              <input id="login-password" {...register('password')} type="password" className="sh-input" />
              {errors.password && (
                <p className="text-xs mt-1" style={{ color: 'var(--color-error)' }}>
                  {errors.password.message}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <input id="login-remember" {...register('rememberMe')} type="checkbox" />
              <label htmlFor="login-remember" className="text-sm">
                Remember me
              </label>
            </div>
            <button type="submit" disabled={isSubmitting} className="btn btn--primary w-full">
              {isSubmitting ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
          <p className="text-center text-sm" style={{ color: 'var(--color-muted)' }}>
            Don&apos;t have an account?{' '}
            <Link to="/register" className="font-semibold" style={{ color: 'var(--color-ink)' }}>
              Register
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
