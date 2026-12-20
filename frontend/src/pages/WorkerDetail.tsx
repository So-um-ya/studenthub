import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bookmark, CheckCircle, MapPin, MessageSquare, Star } from 'lucide-react';
import Navbar from '../components/Navbar';
import { useAuth } from '../context/useAuth';
import { messagesApi, requestsApi, usersApi } from '../lib/api';

interface ServiceItem {
  id: string;
  title: string;
  description?: string;
  price?: { amount: number; currency: string; type: string };
  category?: { name: string };
}

interface ReviewItem {
  id: string;
  rating: number;
  comment: string;
  reviewer?: { name: string };
}

const WorkerDetail = () => {
  const { id } = useParams<{ id: string }>();
  const { user: authUser } = useAuth();
  const navigate = useNavigate();

  const [selectedService, setSelectedService] = useState<ServiceItem | null>(null);
  const [requestMessage, setRequestMessage] = useState('');
  const [proposedPrice, setProposedPrice] = useState('');
  const [requestFeedback, setRequestFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [savedState, setSavedState] = useState<boolean | null>(null);

  const { data: profileData, isLoading, error } = useQuery({
    queryKey: ['worker-profile', id],
    queryFn: async () => {
      const res = await usersApi.getProfile(id!);
      return res.data?.data ?? res.data;
    },
    enabled: !!id,
    retry: false,
  });

  const { data: reviewsData } = useQuery<ReviewItem[]>({
    queryKey: ['worker-reviews', id],
    queryFn: async () => {
      const res = await usersApi.getReviews(id!);
      return res.data?.data?.reviews ?? res.data?.data ?? [];
    },
    enabled: !!id,
    retry: false,
  });

  const workerUser = profileData?.user ?? {};
  const services: ServiceItem[] = profileData?.services ?? [];
  const skills: Array<string | { name: string }> = profileData?.skills ?? [];
  const reviews = reviewsData ?? [];
  const isSaved = savedState ?? Boolean(profileData?.isSaved);

  const handleToggleSave = async () => {
    if (!authUser) {
      navigate('/login');
      return;
    }
    if (!id) return;
    try {
      const res = await usersApi.toggleSave(id);
      const next = res.data?.data?.saved ?? !isSaved;
      setSavedState(Boolean(next));
    } catch {
      // ignore
    }
  };

  const handleMessage = async () => {
    if (!authUser) {
      navigate('/login');
      return;
    }
    const recipientId = workerUser.id || id;
    if (!recipientId) return;
    try {
      const res = await messagesApi.openConversation({
        recipientId,
        serviceId: services[0]?.id,
      });
      const convId = res.data?.data?.conversation?.id ?? res.data?.data?.id;
      navigate(convId ? `/messages?c=${convId}` : '/messages');
    } catch {
      navigate('/messages');
    }
  };

  const handleCreateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedService) return;
    if (!authUser) {
      navigate('/login');
      return;
    }
    setSubmitting(true);
    setRequestFeedback(null);
    try {
      await requestsApi.create({
        serviceId: selectedService.id,
        message: requestMessage.trim(),
        proposedPrice: proposedPrice ? Number(proposedPrice) : undefined,
        source: 'BROWSE',
      });
      setRequestFeedback('Request sent. Track it in your Dashboard.');
      setRequestMessage('');
      setProposedPrice('');
      setSelectedService(null);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Could not send request. Make sure your account is verified.';
      setRequestFeedback(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="sh-page">
      <Navbar />

      <main className="container flex-1 py-12">
        <Link to="/" className="text-sm font-semibold" style={{ color: 'var(--color-muted)' }}>
          ← Back to directory
        </Link>

        {isLoading && (
          <p className="mt-8 text-base" style={{ color: 'var(--color-muted)' }}>
            Loading student profile…
          </p>
        )}

        {error && !isLoading && (
          <div className="sh-well mt-8">
            <p className="font-semibold">Profile not found</p>
            <p className="text-sm mt-1" style={{ color: 'var(--color-muted)' }}>
              This student profile may not exist or the backend is offline.
            </p>
          </div>
        )}

        {profileData && (
          <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-8 space-y-10">
              {/* Header */}
              <section className="sh-card space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h1 className="text-3xl font-bold">{workerUser.name || 'Student'}</h1>
                      {workerUser.isVerified && (
                        <CheckCircle size={18} style={{ color: 'var(--color-accent)' }} aria-label="Verified" />
                      )}
                    </div>
                    {workerUser.college?.name && (
                      <p className="flex items-center gap-1.5 text-sm" style={{ color: 'var(--color-muted)' }}>
                        <MapPin size={14} aria-hidden="true" />
                        <span>{workerUser.college.name}</span>
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {profileData.isOpenToWork && <span className="tag tag--in">Open</span>}
                    <button type="button" onClick={handleToggleSave} className="btn">
                      <Bookmark size={15} aria-hidden="true" />
                      {isSaved ? 'Saved' : 'Save'}
                    </button>
                    <button type="button" onClick={handleMessage} className="btn btn--primary">
                      <MessageSquare size={15} aria-hidden="true" />
                      Message
                    </button>
                  </div>
                </div>

                {profileData.bio && (
                  <p className="text-base" style={{ color: 'var(--color-ink-2)' }}>
                    {profileData.bio}
                  </p>
                )}

                {skills.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-2">
                    {skills.map((s, idx) => {
                      const label = typeof s === 'string' ? s : s.name;
                      return (
                        <span key={`${label}-${idx}`} className="tag tag--out">
                          {label}
                        </span>
                      );
                    })}
                  </div>
                )}
              </section>

              {requestFeedback && (
                <div className="sh-well">
                  <p className="text-sm font-semibold">{requestFeedback}</p>
                </div>
              )}

              {/* Services */}
              <section className="space-y-4">
                <h2 className="text-2xl font-bold">Services offered</h2>
                {services.length === 0 ? (
                  <p className="text-sm" style={{ color: 'var(--color-muted)' }}>
                    No active services listed yet.
                  </p>
                ) : (
                  <div className="sh-ruled-list">
                    {services.map((svc) => (
                      <div key={svc.id} className="sh-ruled-row items-start">
                        <div className="space-y-1 min-w-0">
                          <p className="font-semibold text-base">{svc.title}</p>
                          {svc.description && (
                            <p className="text-sm" style={{ color: 'var(--color-ink-2)' }}>
                              {svc.description}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          {svc.price && svc.price.amount > 0 && (
                            <span className="sh-mono-num font-semibold text-sm">
                              {svc.price.currency === 'INR' ? '₹' : svc.price.currency}
                              {svc.price.amount}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (!authUser) {
                                navigate('/login');
                                return;
                              }
                              setSelectedService(svc);
                            }}
                            className="btn btn--primary"
                          >
                            Request
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Reviews */}
              <section className="space-y-4">
                <h2 className="text-2xl font-bold">Reviews</h2>
                {reviews.length === 0 ? (
                  <p className="text-sm" style={{ color: 'var(--color-muted)' }}>
                    No reviews yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {reviews.map((rev) => (
                      <div key={rev.id} className="sh-well space-y-1">
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-semibold">{rev.reviewer?.name || 'Student'}</span>
                          <span className="inline-flex items-center gap-1 sh-mono-num">
                            <Star size={13} aria-hidden="true" />
                            {rev.rating}
                          </span>
                        </div>
                        <p className="text-sm" style={{ color: 'var(--color-ink-2)' }}>
                          {rev.comment}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Sidebar */}
            <aside className="lg:col-span-4 sh-well space-y-4">
              <h3 className="text-lg font-bold">Track record</h3>
              <div className="sh-ruled-list text-sm">
                <div className="sh-ruled-row">
                  <span style={{ color: 'var(--color-muted)' }}>Rating</span>
                  <span className="sh-mono-num font-semibold">
                    {profileData.stats?.avgRating > 0 ? profileData.stats.avgRating.toFixed(1) : 'New'}
                  </span>
                </div>
                <div className="sh-ruled-row">
                  <span style={{ color: 'var(--color-muted)' }}>Completed jobs</span>
                  <span className="sh-mono-num font-semibold">
                    {profileData.stats?.completedJobs ?? 0}
                  </span>
                </div>
              </div>
            </aside>
          </div>
        )}

        {/* Request Service Modal */}
        {selectedService && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            style={{ background: 'oklch(16% 0 0 / 0.45)' }}
          >
            <div className="sh-card w-full max-w-md space-y-4" style={{ boxShadow: 'var(--shadow-card)' }}>
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold">Request: {selectedService.title}</h2>
                <button
                  type="button"
                  onClick={() => setSelectedService(null)}
                  className="btn"
                >
                  Close
                </button>
              </div>

              <form onSubmit={handleCreateRequest} className="space-y-4">
                <div>
                  <label htmlFor="req-msg" className="block text-sm font-semibold mb-1.5">
                    What do you need help with?
                  </label>
                  <textarea
                    id="req-msg"
                    required
                    minLength={10}
                    rows={4}
                    value={requestMessage}
                    onChange={(e) => setRequestMessage(e.target.value)}
                    placeholder="Describe your task, timeline, and details (min 10 characters)"
                    className="sh-input"
                  />
                </div>

                <div>
                  <label htmlFor="req-price" className="block text-sm font-semibold mb-1.5">
                    Proposed price (optional)
                  </label>
                  <input
                    id="req-price"
                    type="number"
                    min={0}
                    value={proposedPrice}
                    onChange={(e) => setProposedPrice(e.target.value)}
                    placeholder={
                      selectedService.price?.amount ? String(selectedService.price.amount) : '300'
                    }
                    className="sh-input"
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setSelectedService(null)} className="btn">
                    Cancel
                  </button>
                  <button type="submit" disabled={submitting} className="btn btn--primary">
                    {submitting ? 'Sending…' : 'Send request'}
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

export default WorkerDetail;
