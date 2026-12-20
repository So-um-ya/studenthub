import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Moon, Sun } from 'lucide-react';
import { useAuth } from '../context/useAuth';
import { messagesApi } from '../lib/api';

function getInitialMode(): 'light' | 'dark' {
  const attr = document.documentElement.dataset.mode;
  if (attr === 'dark' || attr === 'light') return attr;
  if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) return 'dark';
  return 'light';
}

const Navbar = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'light' | 'dark'>(getInitialMode);

  useEffect(() => {
    document.documentElement.dataset.mode = mode;
    localStorage.setItem('studenthub-mode', mode);
  }, [mode]);

  const { data: unreadCount = 0 } = useQuery<number>({
    queryKey: ['unread-messages', user?.id],
    queryFn: async () => {
      const res = await messagesApi.unread();
      return res.data?.data?.count ?? res.data?.data?.unread ?? 0;
    },
    enabled: !!user,
    retry: false,
  });

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const toggleMode = () => {
    setMode((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  return (
    <header className="sh-nav">
      <div className="container sh-nav-inner">
        <Link to="/" className="sh-wordmark">
          StudentHub
        </Link>

        <nav aria-label="Primary navigation" className="sh-nav-links">
          <Link to="/" className="sh-nav-link">
            Explore
          </Link>
          <Link to="/search" className="sh-nav-link">
            Search
          </Link>
          <Link to="/jobs" className="sh-nav-link">
            Jobs
          </Link>
          <Link to="/messages" className="sh-nav-link inline-flex items-center gap-1.5">
            <span>Messages</span>
            {unreadCount > 0 && <span className="tag tag--in sh-mono-num">{unreadCount}</span>}
          </Link>
          <Link to="/dashboard" className="sh-nav-link">
            Dashboard
          </Link>
          <Link to="/profile" className="sh-nav-link">
            Profile
          </Link>
          <button
            type="button"
            onClick={toggleMode}
            aria-label={mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="btn"
          >
            {mode === 'dark' ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
          </button>
          {user ? (
            <button type="button" onClick={handleLogout} className="btn">
              Logout
            </button>
          ) : (
            <Link to="/login" className="btn btn--primary">
              Login
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
};

export default Navbar;
