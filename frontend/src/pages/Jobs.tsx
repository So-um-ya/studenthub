import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Navbar from '../components/Navbar';
import { useAuth } from '../context/useAuth';
import { jobsApi } from '../lib/api';

interface JobItem {
  id: string;
  title: string;
  description: string;
  status?: string;
  budget?: { min?: number; max?: number; currency?: string; isNegotiable?: boolean };
  skills?: string[];
  poster?: { name?: string };
}

const Jobs = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [budgetMax, setBudgetMax] = useState('');
  const [skillsInput, setSkillsInput] = useState('');
  const [applyingJob, setApplyingJob] = useState<JobItem | null>(null);
  const [coverLetter, setCoverLetter] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const { data: jobs = [], isLoading } = useQuery<JobItem[]>({
    queryKey: ['open-jobs'],
    queryFn: async () => {
      const res = await jobsApi.list();
      return res.data?.data?.jobs ?? res.data?.data ?? [];
    },
    retry: false,
  });

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      navigate('/login');
      return;
    }
    setFeedback(null);
    try {
      await jobsApi.create({
        title: title.trim(),
        description: description.trim(),
        skills: skillsInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        budget: budgetMax ? { max: Number(budgetMax), isNegotiable: true } : { isNegotiable: true },
      });
      setTitle('');
      setDescription('');
      setBudgetMax('');
      setSkillsInput('');
      setShowCreate(false);
      setFeedback('Job posted.');
      queryClient.invalidateQueries({ queryKey: ['open-jobs'] });
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Could not post job. Verified student account required.';
      setFeedback(msg);
    }
  };

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applyingJob) return;
    if (!user) {
      navigate('/login');
      return;
    }
    setFeedback(null);
    try {
      await jobsApi.apply(applyingJob.id, { coverLetter: coverLetter.trim() });
      setCoverLetter('');
      setApplyingJob(null);
      setFeedback('Application submitted.');
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Could not submit application.';
      setFeedback(msg);
    }
  };

  return (
    <div className="sh-page">
      <Navbar />

      <main className="container flex-1 py-12 space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold">Campus jobs</h1>
            <p className="mt-2 text-base" style={{ color: 'var(--color-ink-2)' }}>
              Open requests posted by students across colleges.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!user) {
                navigate('/login');
                return;
              }
              setShowCreate((v) => !v);
            }}
            className="btn btn--primary"
          >
            {showCreate ? 'Close form' : 'Post a job'}
          </button>
        </div>

        {feedback && (
          <div className="sh-well">
            <p className="text-sm font-semibold">{feedback}</p>
          </div>
        )}

        {showCreate && (
          <form onSubmit={handleCreateJob} className="sh-card space-y-4 max-w-2xl">
            <h2 className="text-xl font-bold">New job request</h2>
            <div>
              <label htmlFor="job-title" className="block text-sm font-semibold mb-1.5">
                Title
              </label>
              <input
                id="job-title"
                required
                minLength={6}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Need help debugging Spring Boot REST API"
                className="sh-input"
              />
            </div>
            <div>
              <label htmlFor="job-desc" className="block text-sm font-semibold mb-1.5">
                Description
              </label>
              <textarea
                id="job-desc"
                required
                minLength={20}
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe scope, deliverables, and deadline"
                className="sh-input"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="job-skills" className="block text-sm font-semibold mb-1.5">
                  Skills (comma-separated)
                </label>
                <input
                  id="job-skills"
                  value={skillsInput}
                  onChange={(e) => setSkillsInput(e.target.value)}
                  placeholder="Java, Spring Boot"
                  className="sh-input"
                />
              </div>
              <div>
                <label htmlFor="job-budget" className="block text-sm font-semibold mb-1.5">
                  Max budget (INR)
                </label>
                <input
                  id="job-budget"
                  type="number"
                  min={0}
                  value={budgetMax}
                  onChange={(e) => setBudgetMax(e.target.value)}
                  placeholder="500"
                  className="sh-input"
                />
              </div>
            </div>
            <button type="submit" className="btn btn--primary">
              Publish job
            </button>
          </form>
        )}

        {isLoading ? (
          <p className="text-sm" style={{ color: 'var(--color-muted)' }}>
            Loading open jobs…
          </p>
        ) : jobs.length === 0 ? (
          <div className="sh-well space-y-2">
            <p className="font-semibold">No open jobs yet</p>
            <p className="text-sm" style={{ color: 'var(--color-muted)' }}>
              Be the first to post a campus job request.
            </p>
          </div>
        ) : (
          <div className="sh-ruled-list">
            {jobs.map((job) => (
              <div key={job.id} className="sh-ruled-row items-start">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-bold">{job.title}</h2>
                    <span className="tag tag--in">{job.status || 'OPEN'}</span>
                  </div>
                  <p className="text-sm" style={{ color: 'var(--color-ink-2)' }}>
                    {job.description}
                  </p>
                  {job.skills && job.skills.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {job.skills.map((skill) => (
                        <span key={skill} className="tag tag--out">
                          {skill}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  {job.budget?.max ? (
                    <span className="sh-mono-num font-semibold text-sm">
                      Up to ₹{job.budget.max}
                    </span>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      if (!user) {
                        navigate('/login');
                        return;
                      }
                      setApplyingJob(job);
                    }}
                    className="btn btn--primary"
                  >
                    Apply
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {applyingJob && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            style={{ background: 'oklch(16% 0 0 / 0.45)' }}
          >
            <div className="sh-card w-full max-w-md space-y-4" style={{ boxShadow: 'var(--shadow-card)' }}>
              <h2 className="text-xl font-bold">Apply to: {applyingJob.title}</h2>
              <form onSubmit={handleApply} className="space-y-4">
                <div>
                  <label htmlFor="apply-cover" className="block text-sm font-semibold mb-1.5">
                    Pitch / cover note
                  </label>
                  <textarea
                    id="apply-cover"
                    required
                    minLength={10}
                    rows={4}
                    value={coverLetter}
                    onChange={(e) => setCoverLetter(e.target.value)}
                    placeholder="Explain how you can help and your availability"
                    className="sh-input"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setApplyingJob(null)} className="btn">
                    Cancel
                  </button>
                  <button type="submit" className="btn btn--primary">
                    Submit application
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default Jobs;
