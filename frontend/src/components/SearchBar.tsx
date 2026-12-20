import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { searchApi } from '../lib/api';

interface SearchBarProps {
  onResults?: (data: unknown) => void;
}

const SearchBar: React.FC<SearchBarProps> = ({ onResults }) => {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    if (!onResults) {
      navigate(`/search?q=${encodeURIComponent(trimmed)}`);
      return;
    }

    setLoading(true);
    try {
      const { data } = await searchApi.aiSearch(trimmed);
      onResults(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-3 w-full max-w-2xl">
      <div className="relative flex-1">
        <Search
          size={18}
          aria-hidden="true"
          className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          style={{ color: 'var(--color-muted)' }}
        />
        <input
          id="hero-search"
          name="q"
          type="search"
          aria-label="Search campus services"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="What do you need help with? (e.g. Java debugging, video editing)"
          className="sh-input sh-input--with-icon"
        />
      </div>
      <button type="submit" disabled={loading} className="btn btn--primary shrink-0">
        {loading ? 'Searching…' : 'Search'}
      </button>
    </form>
  );
};

export default SearchBar;
