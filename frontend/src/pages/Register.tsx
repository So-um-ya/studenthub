import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, useNavigate } from 'react-router-dom';
import api from '../lib/api';

const registerSchema = z.object({
  name: z.string().min(2, 'Name is required'),
  email: z.string().email('Invalid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  confirmPassword: z.string().min(6, 'Password must be at least 6 characters'),
  collegeId: z.string().min(1, 'Please select a college'),
  department: z.string().min(1, 'Department is required'),
  year: z.string().min(1, 'Year is required'),
  terms: z.literal(true, {
    errorMap: () => ({ message: 'You must accept the terms' }),
  }),
}).refine(data => data.password === data.confirmPassword, {
  message: "Passwords don't match",
  path: ["confirmPassword"],
});

type RegisterInputs = z.infer<typeof registerSchema>;

// Mock colleges
const MOCK_COLLEGES = [
  { id: '1', name: 'MIT' },
  { id: '2', name: 'Stanford' },
  { id: '3', name: 'Harvard' },
];

export default function Register() {
  const [error, setError] = useState<string | null>(null);
  const [colleges, setColleges] = useState(MOCK_COLLEGES);
  const navigate = useNavigate();

  useEffect(() => {
    api
      .get('/colleges')
      .then((res) => {
        const items = res.data?.data?.colleges ?? res.data?.data ?? [];
        if (Array.isArray(items) && items.length > 0) {
          setColleges(
            items.map((c: { id?: string; _id?: string; name: string }) => ({
              id: c.id || c._id || c.name,
              name: c.name,
            }))
          );
        }
      })
      .catch(() => {
        // Keep fallback colleges when backend is unreachable
      });
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterInputs>({
    resolver: zodResolver(registerSchema),
  });

  const onSubmit = async (data: RegisterInputs) => {
    try {
      setError(null);
      await api.post('/auth/register', {
        name: data.name,
        email: data.email,
        password: data.password,
        collegeId: data.collegeId,
        department: data.department,
        year: data.year,
      });
      navigate('/login');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Registration failed');
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md rounded-lg bg-white p-8 shadow-md">
        <h2 className="mb-6 text-2xl font-bold">Register</h2>
        {error && <p className="mb-4 text-red-500">{error}</p>}
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="block text-sm font-medium">Name</label>
            <input {...register('name')} className="w-full rounded border p-2" />
            {errors.name && <p className="text-sm text-red-500">{errors.name.message}</p>}
          </div>
          <div>
            <label className="block text-sm font-medium">Email</label>
            <input {...register('email')} type="email" className="w-full rounded border p-2" />
            {errors.email && <p className="text-sm text-red-500">{errors.email.message}</p>}
          </div>
          <div>
            <label className="block text-sm font-medium">Password</label>
            <input {...register('password')} type="password" className="w-full rounded border p-2" />
            {errors.password && <p className="text-sm text-red-500">{errors.password.message}</p>}
          </div>
          <div>
            <label className="block text-sm font-medium">Confirm Password</label>
            <input {...register('confirmPassword')} type="password" className="w-full rounded border p-2" />
            {errors.confirmPassword && <p className="text-sm text-red-500">{errors.confirmPassword.message}</p>}
          </div>
          <div>
            <label className="block text-sm font-medium">College</label>
            <select {...register('collegeId')} className="w-full rounded border p-2">
              <option value="">Select college</option>
              {colleges.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            {errors.collegeId && <p className="text-sm text-red-500">{errors.collegeId.message}</p>}
          </div>
          <div>
            <label className="block text-sm font-medium">Department</label>
            <input {...register('department')} className="w-full rounded border p-2" />
            {errors.department && <p className="text-sm text-red-500">{errors.department.message}</p>}
          </div>
           <div>
            <label className="block text-sm font-medium">Year</label>
            <input {...register('year')} className="w-full rounded border p-2" />
            {errors.year && <p className="text-sm text-red-500">{errors.year.message}</p>}
          </div>
          <div className="flex items-center gap-2">
            <input {...register('terms')} type="checkbox" />
            <label className="text-sm">I accept the terms</label>
          </div>
           {errors.terms && <p className="text-sm text-red-500">{errors.terms.message}</p>}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded bg-blue-600 p-2 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {isSubmitting ? 'Registering...' : 'Register'}
          </button>
        </form>
        <p className="mt-4 text-center text-sm">
          Already have an account?{' '}
          <Link to="/login" className="text-blue-600 hover:underline">
            Login
          </Link>
        </p>
      </div>
    </div>
  );
}
