import React, { useState } from 'react';
import { searchApi } from '../lib/api';

const SearchBar = ({ onResults }) => {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSearch = async (e) => {
    e.preventDefault();
    if (!query) return;
    setLoading(true);
    try {
      const { data } = await searchApi.aiSearch(query);
      onResults(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSearch} className="max-w-xl mx-auto">
      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="What do you need help with?"
        className="w-full p-4 rounded-xl border border-gray-300 shadow-sm"
      />
      <button disabled={loading} className="mt-2 text-blue-600 font-medium">
        {loading ? 'AI is thinking...' : 'Search'}
      </button>
    </form>
  );
};

export default SearchBar;
