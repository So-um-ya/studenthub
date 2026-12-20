import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight } from 'lucide-react';
import SearchBar from '../components/SearchBar';
import Navbar from '../components/Navbar';
import { WorkerCard, WorkerCardData } from '../components/WorkerCard';
import api from '../lib/api';

const FALLBACK_WORKERS: WorkerCardData[] = [
  {
    id: 'w1',
    user: {
      id: 'w1',
      name: 'Rahul Sharma',
      avatarUrl: null,
      isVerified: true,
      college: { id: 'c1', name: 'ABC University', city: 'Bangalore' },
      department: 'Computer Science',
      year: 3,
      isDemo: true,
    },
    profileId: null,
    headline: 'Java & Spring Boot debugging',
    stats: { avgRating: 4.8, reviewCount: 18, completedJobs: 18, completionRate: 100, responseRate: 98, avgResponseMinutes: 15 },
    skills: [
      { name: 'Java', level: 'EXPERT', slug: 'java', yearsExperience: 3 },
      { name: 'Spring Boot', level: 'ADVANCED', slug: 'spring-boot', yearsExperience: 2 },
    ],
    topService: {
      id: 's1',
      title: 'Java Project Debugging & Tutoring',
      price: { amount: 300, currency: 'INR', type: 'HOURLY' },
      category: { name: 'Programming', slug: 'programming' },
      stats: null,
    },
    rateRange: { min: 300, max: 300, currency: 'INR' },
    isOpenToWork: true,
  },
];

const FALLBACK_CATEGORIES = [
  { name: 'Programming', slug: 'programming', note: 'Debugging, assignments, web apps' },
  { name: 'Media', slug: 'media', note: 'Event reels, editing, photography' },
  { name: 'Design', slug: 'design', note: 'Posters, UI mockups, slide decks' },
  { name: 'Tutoring', slug: 'tutoring', note: '1-on-1 exam prep and mentoring' },
];

const Home = () => {
  const navigate = useNavigate();
  const suggestions = ['Python tutor', 'Video editor', 'Java help'];

  const { data: workers } = useQuery<WorkerCardData[]>({
    queryKey: ['home-workers'],
    queryFn: async () => {
      const res = await api.get('/users/workers', { params: { limit: 6 } });
      const items = res.data?.data?.workers ?? res.data?.data ?? [];
      return Array.isArray(items) && items.length > 0 ? items : FALLBACK_WORKERS;
    },
    retry: false,
  });

  const { data: categories } = useQuery<{ name: string; slug: string; note?: string }[]>({
    queryKey: ['home-categories'],
    queryFn: async () => {
      const res = await api.get('/categories');
      const items = res.data?.data?.categories ?? res.data?.data ?? [];
      if (Array.isArray(items) && items.length > 0) {
        return items.map((c: { name: string; slug: string }) => ({
          name: c.name,
          slug: c.slug,
        }));
      }
      return FALLBACK_CATEGORIES;
    },
    retry: false,
  });

  const displayedWorkers = workers ?? FALLBACK_WORKERS;
  const displayedCategories = categories ?? FALLBACK_CATEGORIES;
  const openCount = displayedWorkers.filter((w) => w.isOpenToWork).length;

  return (
    <div className="sh-page">
      <Navbar />

      <main className="flex-1">
        {/* Hero: Ledge posture — left headline + AI search, right live campus ledger */}
        <section
          className="py-16 lg:py-20"
          style={{ borderBottom: 'var(--rule-hair) solid var(--color-rule)' }}
        >
          <div className="container grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-7 space-y-6 min-w-0">
              <h1>Find skilled students on campus.</h1>
              <p className="lead" style={{ color: 'var(--color-ink-2)' }}>
                Book verified peers across colleges for tutoring, code, design, and campus media.
              </p>

              <div className="pt-2">
                <SearchBar />
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-sm" style={{ color: 'var(--color-muted)' }}>
                  Try:
                </span>
                {suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => navigate(`/search?q=${encodeURIComponent(s)}`)}
                    className="tag tag--out hover:border-[var(--color-ink)] cursor-pointer"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            {/* Live Campus Ledger (Signature) */}
            <aside className="lg:col-span-5 sh-well">
              <div className="flex items-baseline justify-between pb-4" style={{ borderBottom: 'var(--rule-hair) solid var(--color-ink)' }}>
                <span className="font-semibold text-base">Campus availability</span>
                <span className="tag tag--in sh-mono-num">{openCount} open</span>
              </div>

              <div className="divide-y" style={{ borderColor: 'var(--color-rule)' }}>
                {displayedWorkers.slice(0, 3).map((worker) => (
                  <div
                    key={worker.id}
                    className="py-3.5 flex items-center justify-between gap-4"
                    style={{ borderColor: 'var(--color-rule)' }}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-sm truncate">{worker.user.name}</p>
                      <p className="text-xs truncate" style={{ color: 'var(--color-muted)' }}>
                        {worker.user.college?.name ?? 'Campus'}
                        {worker.skills[0] ? ` — ${worker.skills[0].name}` : ''}
                      </p>
                    </div>
                    <span className="tag tag--in shrink-0">Open</span>
                  </div>
                ))}
              </div>

              <div className="pt-4 mt-2 flex items-center justify-between text-sm" style={{ borderTop: 'var(--rule-hair) solid var(--color-rule)' }}>
                <span style={{ color: 'var(--color-muted)' }}>Verified campus roster</span>
                <Link to="/register" className="font-semibold inline-flex items-center gap-1 hover:text-[var(--color-accent)]">
                  Offer your skills
                  <ArrowUpRight size={15} aria-hidden="true" />
                </Link>
              </div>
            </aside>
          </div>
        </section>

        {/* Featured Workers */}
        <section className="py-16 lg:py-20">
          <div className="container">
            <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
              <div>
                <h2>Featured students</h2>
                <p className="mt-2 text-base" style={{ color: 'var(--color-ink-2)' }}>
                  Peers open for project help, tutoring, and campus gigs.
                </p>
              </div>
              <Link to="/search" className="btn">
                Browse all
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {displayedWorkers.map((worker) => (
                <WorkerCard
                  key={worker.id}
                  worker={worker}
                  onClick={(workerId) => navigate(`/workers/${workerId}`)}
                />
              ))}
            </div>
          </div>
        </section>

        {/* Browse Categories: Ruled notice list */}
        <section
          className="py-16 lg:py-20"
          style={{
            background: 'var(--color-paper-2)',
            borderTop: 'var(--rule-hair) solid var(--color-rule)',
            borderBottom: 'var(--rule-hair) solid var(--color-rule)',
          }}
        >
          <div className="container grid grid-cols-1 lg:grid-cols-12 gap-10">
            <div className="lg:col-span-4">
              <h2>Browse by discipline</h2>
              <p className="mt-3 text-base" style={{ color: 'var(--color-ink-2)' }}>
                Select a category to search matching students and services.
              </p>
            </div>

            <div className="lg:col-span-8 sh-ruled-list">
              {displayedCategories.map((cat) => (
                <button
                  key={cat.slug || cat.name}
                  type="button"
                  onClick={() => navigate(`/search?q=${encodeURIComponent(cat.name)}`)}
                  className="sh-ruled-row w-full text-left group cursor-pointer bg-transparent border-x-0 border-t-0"
                >
                  <span className="font-semibold text-lg group-hover:text-[var(--color-accent)]">
                    {cat.name}
                  </span>
                  <span className="inline-flex items-center gap-2 text-sm" style={{ color: 'var(--color-muted)' }}>
                    Explore
                    <ArrowUpRight size={16} aria-hidden="true" />
                  </span>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Worker CTA */}
        <section className="py-16 lg:py-20">
          <div className="container flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div>
              <h2>Offer your skills on campus</h2>
              <p className="mt-2 text-base" style={{ color: 'var(--color-ink-2)' }}>
                Create a student profile, list your hourly or project rates, and receive direct requests.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 shrink-0">
              <Link to="/register" className="btn btn--primary">
                Create a Worker Profile
              </Link>
              <Link to="/login" className="btn">
                Sign in
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer
        className="py-8"
        style={{ borderTop: 'var(--rule-hair) solid var(--color-rule)', color: 'var(--color-muted)' }}
      >
        <div className="container flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-sm">
          <span className="font-semibold" style={{ color: 'var(--color-ink)' }}>
            StudentHub
          </span>
          <span>Campus peer-to-peer services directory</span>
        </div>
      </footer>
    </div>
  );
};

export default Home;
