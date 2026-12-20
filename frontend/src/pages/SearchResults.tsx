import React from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { searchApi } from '../lib/api';
import { WorkerCard, WorkerCardData } from '../components/WorkerCard';
import Navbar from '../components/Navbar';

const SearchResults = () => {
  const [searchParams] = useSearchParams();
  const query = searchParams.get('q') || '';

  const { data, isLoading, error } = useQuery({
    queryKey: ['ai-search', query],
    queryFn: async () => {
      if (!query) return null;
      const response = await searchApi.aiSearch(query);
      return response.data; // Assuming response.data contains the list of workers
    },
    enabled: !!query,
  });

  const suggestions = ['Python tutoring', 'Logo design', 'Java help', 'Video editing'];

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />

      <main className="max-w-6xl mx-auto px-4 py-8">
        <h1 className="text-2xl font-bold text-slate-900 mb-6">
          Results for "{query}"
        </h1>

        {isLoading && (
          <div className="space-y-4 text-center py-20">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600 mx-auto" />
            <p className="text-lg text-slate-600">Finding matching students...</p>
          </div>
        )}

        {!isLoading && error && (
          <div className="text-center py-20 text-red-600">
            Error fetching results. Please try again.
          </div>
        )}

        {!isLoading && !error && (!data || data.length === 0) && (
          <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center">
            <h2 className="text-xl font-semibold text-slate-900 mb-2">No results found</h2>
            <p className="text-slate-600 mb-6">Try a different search query or explore these categories:</p>
            <div className="flex flex-wrap justify-center gap-3">
              {suggestions.map((s) => (
                <Link
                  key={s}
                  to={`/search?q=${encodeURIComponent(s)}`}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-full text-sm font-medium text-slate-700 transition"
                >
                  {s}
                </Link>
              ))}
            </div>
          </div>
        )}

        {!isLoading && !error && data && data.length > 0 && (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {data.map((worker: WorkerCardData) => (
              <WorkerCard key={worker.id} worker={worker} />
            ))}
          </div>
        )}
      </main>
    </div>
  );
};

export default SearchResults;
