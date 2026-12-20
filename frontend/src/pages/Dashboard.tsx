import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Navbar from '../components/Navbar';
import { useAuth } from '../context/useAuth';
import { requestsApi, reviewsApi, servicesApi, usersApi } from '../lib/api';

type TabKey = 'requests' | 'services' | 'reviews' | 'saved';

interface RequestRow {
  id: string;
  status: string;
  message?: string;
  service?: { title?: string };
  customer?: { id?: string; name?: string };
  worker?: { id?: string; name?: string };
  price?: { amount?: number; currency?: string };
}

interface ServiceRow {
  id: string;
  title: string;
  description: string;
  status: string;
  categorySlug?: string;
  price?: { amount: number; currency: string; type: string };
}

interface PendingReviewRow {
  id: string;
  service?: { title?: string };
  worker?: { name?: string };
}

interface SavedWorkerRow {
  id: string;
  user?: { id?: string; name?: string; college?: { name?: string } };
}

const Dashboard = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<TabKey>('requests');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [showNewService, setShowNewService] = useState(false);

  // New service form
  const [svcTitle, setSvcTitle] = useState('');
  const [svcDesc, setSvcDesc] = useState('');
  const [svcCategory, setSvcCategory] = useState('programming');
  const [svcSkills, setSvcSkills] = useState('');
  const [svcAmount, setSvcAmount] = useState('300');
  const [svcType, setSvcType] = useState<'HOURLY' | 'FIXED' | 'NEGOTIABLE'>('HOURLY');

  // Review form
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');

  const { data: myProfile } = useQuery({
    queryKey: ['dashboard-profile', user?.id],
    queryFn: async () => {
      const res = await usersApi.getProfile('me');
      return res.data?.data ?? null;
    },
    enabled: !!user,
    retry: false,
  });

  const { data: requests = [] } = useQuery<RequestRow[]>({
    queryKey: ['dashboard-requests', user?.id],
    queryFn: async () => {
      const res = await requestsApi.list();
      return res.data?.data?.requests ?? res.data?.data ?? [];
    },
    enabled: !!user,
    retry: false,
  });

  const { data: myServices = [] } = useQuery<ServiceRow[]>({
    queryKey: ['dashboard-services', user?.id],
    queryFn: async () => {
      const res = await servicesApi.mine();
      return res.data?.data?.services ?? res.data?.data ?? [];
    },
    enabled: !!user,
    retry: false,
  });

  const { data: pendingReviews = [] } = useQuery<PendingReviewRow[]>({
    queryKey: ['dashboard-pending-reviews', user?.id],
    queryFn: async () => {
      const res = await reviewsApi.pending();
      return res.data?.data?.requests ?? res.data?.data ?? [];
    },
    enabled: !!user,
    retry: false,
  });

  const { data: savedWorkers = [] } = useQuery<SavedWorkerRow[]>({
    queryKey: ['dashboard-saved', user?.id],
    queryFn: async () => {
      const res = await usersApi.listSaved();
      return res.data?.data?.workers ?? res.data?.data ?? [];
    },
    enabled: !!user,
    retry: false,
  });

  const isOpenToWork = Boolean(myProfile?.isOpenToWork);

  const handleToggleAvailability = async () => {
    setFeedback(null);
    try {
      await usersApi.updateMe({ isOpenToWork: !isOpenToWork });
      queryClient.invalidateQueries({ queryKey: ['dashboard-profile'] });
      setFeedback(`Availability set to ${!isOpenToWork ? 'Open' : 'Paused'}.`);
    } catch {
      setFeedback('Could not update availability.');
    }
  };

  const handleTransition = async (
    requestId: string,
    action: 'accept' | 'reject' | 'start' | 'deliver' | 'complete' | 'cancel'
  ) => {
    setFeedback(null);
    try {
      await requestsApi.transition(requestId, action);
      queryClient.invalidateQueries({ queryKey: ['dashboard-requests'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-pending-reviews'] });
      setFeedback(`Request updated (${action}).`);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        `Action "${action}" failed.`;
      setFeedback(msg);
    }
  };

  const handleCreateService = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await servicesApi.create({
        title: svcTitle.trim(),
        description: svcDesc.trim(),
        category: svcCategory,
        skills: svcSkills
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        price: { amount: Number(svcAmount) || 0, currency: 'INR', type: svcType },
      });
      setSvcTitle('');
      setSvcDesc('');
      setSvcSkills('');
      setShowNewService(false);
      queryClient.invalidateQueries({ queryKey: ['dashboard-services'] });
      setFeedback('Service published.');
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Could not create service. Verified student account required.';
      setFeedback(msg);
    }
  };

  const handleToggleServiceStatus = async (svc: ServiceRow) => {
    const next = svc.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
    try {
      await servicesApi.setStatus(svc.id, next);
      queryClient.invalidateQueries({ queryKey: ['dashboard-services'] });
    } catch {
      setFeedback('Could not update service status.');
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewingId) return;
    try {
      await reviewsApi.create({
        requestId: reviewingId,
        rating: reviewRating,
        comment: reviewComment.trim(),
      });
      setReviewingId(null);
      setReviewComment('');
      queryClient.invalidateQueries({ queryKey: ['dashboard-pending-reviews'] });
      setFeedback('Review submitted.');
    } catch {
      setFeedback('Could not submit review.');
    }
  };

  return (
    <div className="sh-page">
      <Navbar />

      <main className="container flex-1 py-12 space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold">Dashboard</h1>
            <p className="mt-1 text-base" style={{ color: 'var(--color-ink-2)' }}>
              Manage your service listings, incoming requests, reviews, and saved students.
            </p>
          </div>

          {user && (
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={handleToggleAvailability} className="btn">
                Status:{' '}
                <span className={`tag ${isOpenToWork ? 'tag--in' : 'tag--out'}`}>
                  {isOpenToWork ? 'Open' : 'Paused'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('services');
                  setShowNewService((v) => !v);
                }}
                className="btn btn--primary"
              >
                {showNewService ? 'Close form' : 'New service'}
              </button>
            </div>
          )}
        </div>

        {!user ? (
          <div className="sh-well space-y-3">
            <p className="font-semibold">Sign in to manage your workspace</p>
            <p className="text-sm" style={{ color: 'var(--color-muted)' }}>
              Demo accounts: rahul@abc.edu, ananya@xyz.edu, or vikram@xyz.edu (password: password123).
            </p>
            <Link to="/login" className="btn btn--primary">
              Sign in
            </Link>
          </div>
        ) : (
          <>
            {feedback && (
              <div className="sh-well">
                <p className="text-sm font-semibold">{feedback}</p>
              </div>
            )}

            {/* Tabs */}
            <div className="flex flex-wrap gap-2 pb-4" style={{ borderBottom: 'var(--rule-hair) solid var(--color-rule)' }}>
              {(
                [
                  ['requests', `Requests (${requests.length})`],
                  ['services', `My services (${myServices.length})`],
                  ['reviews', `Pending reviews (${pendingReviews.length})`],
                  ['saved', `Saved (${savedWorkers.length})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTab(key)}
                  className={tab === key ? 'btn btn--primary' : 'btn'}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Tab: Requests */}
            {tab === 'requests' && (
              <section className="space-y-4">
                {requests.length === 0 ? (
                  <p className="text-sm" style={{ color: 'var(--color-muted)' }}>
                    No service requests yet.
                  </p>
                ) : (
                  <div className="sh-ruled-list">
                    {requests.map((req) => {
                      const isWorker = req.worker?.id === user.id;
                      return (
                        <div key={req.id} className="sh-ruled-row items-start">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-base">
                                {req.service?.title || 'Service request'}
                              </span>
                              <span className="tag tag--in">{req.status}</span>
                            </div>
                            {req.message && (
                              <p className="text-sm" style={{ color: 'var(--color-ink-2)' }}>
                                {req.message}
                              </p>
                            )}
                            <p className="text-xs" style={{ color: 'var(--color-muted)' }}>
                              {isWorker
                                ? `From ${req.customer?.name || 'Customer'}`
                                : `Worker: ${req.worker?.name || 'Student'}`}
                            </p>
                          </div>

                          <div className="flex flex-wrap gap-2 shrink-0">
                            {isWorker && req.status === 'PENDING' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleTransition(req.id, 'accept')}
                                  className="btn btn--primary"
                                >
                                  Accept
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleTransition(req.id, 'reject')}
                                  className="btn"
                                >
                                  Decline
                                </button>
                              </>
                            )}
                            {isWorker && req.status === 'ACCEPTED' && (
                              <button
                                type="button"
                                onClick={() => handleTransition(req.id, 'start')}
                                className="btn btn--primary"
                              >
                                Start work
                              </button>
                            )}
                            {isWorker && req.status === 'IN_PROGRESS' && (
                              <button
                                type="button"
                                onClick={() => handleTransition(req.id, 'deliver')}
                                className="btn btn--primary"
                              >
                                Mark delivered
                              </button>
                            )}
                            {!isWorker && req.status === 'DELIVERED' && (
                              <button
                                type="button"
                                onClick={() => handleTransition(req.id, 'complete')}
                                className="btn btn--primary"
                              >
                                Confirm complete
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* Tab: Services */}
            {tab === 'services' && (
              <section className="space-y-6">
                {showNewService && (
                  <form onSubmit={handleCreateService} className="sh-card space-y-4 max-w-2xl">
                    <h2 className="text-xl font-bold">Create a service</h2>
                    <div>
                      <label htmlFor="svc-title" className="block text-sm font-semibold mb-1.5">
                        Title
                      </label>
                      <input
                        id="svc-title"
                        required
                        minLength={6}
                        value={svcTitle}
                        onChange={(e) => setSvcTitle(e.target.value)}
                        placeholder="e.g. React & TypeScript Code Review"
                        className="sh-input"
                      />
                    </div>
                    <div>
                      <label htmlFor="svc-desc" className="block text-sm font-semibold mb-1.5">
                        Description (min 30 characters)
                      </label>
                      <textarea
                        id="svc-desc"
                        required
                        minLength={30}
                        rows={3}
                        value={svcDesc}
                        onChange={(e) => setSvcDesc(e.target.value)}
                        placeholder="Describe what you offer, deliverables, and turnaround"
                        className="sh-input"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label htmlFor="svc-cat" className="block text-sm font-semibold mb-1.5">
                          Category
                        </label>
                        <select
                          id="svc-cat"
                          value={svcCategory}
                          onChange={(e) => setSvcCategory(e.target.value)}
                          className="sh-input"
                        >
                          <option value="programming">Programming</option>
                          <option value="media">Media</option>
                          <option value="design">Design</option>
                          <option value="tutoring">Tutoring</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor="svc-type" className="block text-sm font-semibold mb-1.5">
                          Pricing
                        </label>
                        <select
                          id="svc-type"
                          value={svcType}
                          onChange={(e) =>
                            setSvcType(e.target.value as 'HOURLY' | 'FIXED' | 'NEGOTIABLE')
                          }
                          className="sh-input"
                        >
                          <option value="HOURLY">Hourly</option>
                          <option value="FIXED">Fixed</option>
                          <option value="NEGOTIABLE">Negotiable</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor="svc-price" className="block text-sm font-semibold mb-1.5">
                          Amount (INR)
                        </label>
                        <input
                          id="svc-price"
                          type="number"
                          min={0}
                          required
                          value={svcAmount}
                          onChange={(e) => setSvcAmount(e.target.value)}
                          className="sh-input"
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="svc-skills" className="block text-sm font-semibold mb-1.5">
                        Skills (comma-separated)
                      </label>
                      <input
                        id="svc-skills"
                        value={svcSkills}
                        onChange={(e) => setSvcSkills(e.target.value)}
                        placeholder="React, TypeScript"
                        className="sh-input"
                      />
                    </div>
                    <button type="submit" className="btn btn--primary">
                      Publish service
                    </button>
                  </form>
                )}

                {myServices.length === 0 ? (
                  <p className="text-sm" style={{ color: 'var(--color-muted)' }}>
                    You haven&apos;t listed any services yet.
                  </p>
                ) : (
                  <div className="sh-ruled-list">
                    {myServices.map((svc) => (
                      <div key={svc.id} className="sh-ruled-row items-start">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-base">{svc.title}</span>
                            <span className={`tag ${svc.status === 'ACTIVE' ? 'tag--in' : 'tag--out'}`}>
                              {svc.status}
                            </span>
                          </div>
                          <p className="text-sm" style={{ color: 'var(--color-ink-2)' }}>
                            {svc.description}
                          </p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          {svc.price && (
                            <span className="sh-mono-num text-sm font-semibold">
                              ₹{svc.price.amount}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleToggleServiceStatus(svc)}
                            className="btn"
                          >
                            {svc.status === 'ACTIVE' ? 'Pause' : 'Activate'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Tab: Pending Reviews */}
            {tab === 'reviews' && (
              <section className="space-y-4">
                {pendingReviews.length === 0 ? (
                  <p className="text-sm" style={{ color: 'var(--color-muted)' }}>
                    No completed requests waiting for a review.
                  </p>
                ) : (
                  <div className="sh-ruled-list">
                    {pendingReviews.map((item) => (
                      <div key={item.id} className="sh-ruled-row">
                        <div>
                          <p className="font-semibold">{item.service?.title || 'Completed service'}</p>
                          <p className="text-xs" style={{ color: 'var(--color-muted)' }}>
                            Worker: {item.worker?.name || 'Student'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setReviewingId(item.id)}
                          className="btn btn--primary"
                        >
                          Leave review
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {reviewingId && (
                  <form onSubmit={handleSubmitReview} className="sh-card space-y-4 max-w-md">
                    <h3 className="text-lg font-bold">Write a review</h3>
                    <div>
                      <label htmlFor="rev-rating" className="block text-sm font-semibold mb-1.5">
                        Rating (1–5)
                      </label>
                      <input
                        id="rev-rating"
                        type="number"
                        min={1}
                        max={5}
                        value={reviewRating}
                        onChange={(e) => setReviewRating(Number(e.target.value))}
                        className="sh-input"
                      />
                    </div>
                    <div>
                      <label htmlFor="rev-comment" className="block text-sm font-semibold mb-1.5">
                        Comment
                      </label>
                      <textarea
                        id="rev-comment"
                        required
                        minLength={10}
                        rows={3}
                        value={reviewComment}
                        onChange={(e) => setReviewComment(e.target.value)}
                        className="sh-input"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setReviewingId(null)} className="btn">
                        Cancel
                      </button>
                      <button type="submit" className="btn btn--primary">
                        Submit review
                      </button>
                    </div>
                  </form>
                )}
              </section>
            )}

            {/* Tab: Saved Workers */}
            {tab === 'saved' && (
              <section className="space-y-4">
                {savedWorkers.length === 0 ? (
                  <p className="text-sm" style={{ color: 'var(--color-muted)' }}>
                    No saved student workers yet.
                  </p>
                ) : (
                  <div className="sh-ruled-list">
                    {savedWorkers.map((w) => (
                      <div key={w.id} className="sh-ruled-row">
                        <div>
                          <p className="font-semibold">{w.user?.name || 'Student'}</p>
                          {w.user?.college?.name && (
                            <p className="text-xs" style={{ color: 'var(--color-muted)' }}>
                              {w.user.college.name}
                            </p>
                          )}
                        </div>
                        <Link to={`/workers/${w.user?.id || w.id}`} className="btn">
                          View profile
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
};

export default Dashboard;
