import React from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { searchApi } from '../lib/api';
import { WorkerCard, WorkerCardData } from '../components/WorkerCard';
import SearchBar from '../components/SearchBar';
import Navbar from '../components/Navbar';

const SearchResults = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const query = searchParams.get('q') || '';

  const { data: parsedIntent } = useQuery({
    queryKey: ['ai-parse', query],
    queryFn: async () => {
      const response = await searchApi.parseQuery(query);
      return response.data?.data ?? response.data;
    },
    enabled: !!query,
    retry: false,
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ['ai-search', query],
    queryFn: async () => {
      if (!query) return null;
      const response = await searchApi.aiSearch(query);
      return response.data?.data ?? response.data;
    },
    enabled: !!query,
    retry: false,
  });

  const suggestions = ['Python tutor', 'Video editor', 'Java help', 'Logo design'];
  const workers: WorkerCardData[] = Array.isArray(data)
    ? data
    : Array.isArray(data?.results)
    ? data.results
    : Array.isArray(data?.workers)
    ? data.workers
    : [];

  const intentSkills: string[] = parsedIntent?.skills ?? [];
  const intentCategory: string | undefined = parsedIntent?.category;
  const intentMaxBudget: number | undefined = parsedIntent?.maxPrice ?? parsedIntent?.budgetMax;

  return (
    <div className="sh-page">
      <Navbar />

      <main className="container flex-1 py-12 space-y-8">
        <div className="space-y-4">
          <h1 className="text-3xl font-bold">
            {query ? `Results for "${query}"` : 'Search campus services'}
          </h1>
          <SearchBar />

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm" style={{ color: 'var(--color-muted)' }}>
              Try:
            </span>
            {suggestions.map((s) => (
              <Link key={s} to={`/search?q=${encodeURIComponent(s)}`} className="tag tag--out">
                {s}
              </Link>
            ))}
          </div>
        </div>

        {/* Parsed AI intent chips */}
        {query && (intentSkills.length > 0 || intentCategory || intentMaxBudget) && (
          <div className="sh-well flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold">AI understood:</span>
            {intentCategory && <span className="tag tag--on">{intentCategory}</span>}
            {intentSkills.map((sk) => (
              <span key={sk} className="tag tag--in">
                {sk}
              </span>
            ))}
            {intentMaxBudget ? (
              <span className="tag tag--out sh-mono-num">Max ₹{intentMaxBudget}</span>
            ) : null}
          </div>
        )}

        {isLoading && (
          <p className="text-sm" style={{ color: 'var(--color-muted)' }}>
            Searching campus talent…
          </p>
        )}

        {error && !isLoading && (
          <div className="sh-well space-y-2">
            <p className="font-semibold">Search unavailable</p>
            <p className="text-sm" style={{ color: 'var(--color-muted)' }}>
              Ensure the backend and AI service are running, or browse featured students on the home page.
            </p>
          </div>
        )}

        {!isLoading && !error && query && workers.length === 0 && (
          <div className="sh-well space-y-2">
            <p className="font-semibold">No matching students found</p>
            <p className="text-sm" style={{ color: 'var(--color-muted)' }}>
              Try a broader skill or post a request on the Campus Jobs board.
            </p>
            <Link to="/jobs" className="btn mt-2">
              Open Jobs board
            </Link>
          </div>
        )}

        {workers.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {workers.map((worker) => (
              <WorkerCard
                key={worker.id}
                worker={worker}
                onClick={(workerId) => navigate(`/workers/${workerId}`)}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  );
};

export default SearchResults;
