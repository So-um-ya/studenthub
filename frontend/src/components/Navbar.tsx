import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../context/useAuth';
import { messagesApi } from '../lib/api';

const Navbar = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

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
