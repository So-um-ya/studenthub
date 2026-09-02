'use strict';

/**
 * Response serialisers.
 *
 * Every list endpoint and every search result funnels through here, so the
 * frontend sees exactly one shape per entity — and private fields (e-mail,
 * refresh tokens, moderation notes) can never leak by accident.
 */

const id = (value) => (value ? String(value._id || value.id || value) : null);

/** Compact user reference used inside cards and message threads. */
function userRef(user) {
  if (!user || typeof user !== 'object') return null;
  return {
    id: id(user),
    name: user.name,
    avatarUrl: user.avatarUrl || null,
    isVerified: Boolean(user.isVerified),
    college: user.college && typeof user.college === 'object'
      ? { id: id(user.college), name: user.college.name, city: user.college.city }
      : null,
    department: user.department || null,
    year: user.year || null,
    isDemo: Boolean(user.isDemo),
  };
}

/**
 * The worker card rendered in AI search results and browse grids.
 * `match` is only present for AI/ranked results.
 */
function workerCard({ user, profile, match, topService, services }) {
  const stats = profile?.stats || {};
  return {
    id: id(user),
    user: userRef(user),
    profileId: id(profile),
    headline: profile?.headline || null,
    bio: profile?.bio || null,
    skills: (profile?.skills || []).map((s) => ({
      name: s.name,
      slug: s.slug,
      level: s.level,
      yearsExperience: s.yearsExperience || 0,
    })),
    availability: profile?.availability
      ? {
          days: profile.availability.days || [],
          slots: profile.availability.slots || [],
          note: profile.availability.note || null,
          pausedUntil: profile.availability.pausedUntil || null,
        }
      : null,
    location: profile?.location
      ? {
          campus: profile.location.campus || null,
          city: profile.location.city || null,
          mode: profile.location.mode || 'HYBRID',
        }
      : null,
    rateRange: profile?.rateRange || null,
    isOpenToWork: profile?.isOpenToWork !== false,
    stats: {
      avgRating: stats.avgRating || 0,
      reviewCount: stats.reviewCount || 0,
      completedJobs: stats.completedJobs || 0,
      completionRate: stats.completionRate || 0,
      responseRate: stats.responseRate || 0,
      avgResponseMinutes: stats.avgResponseMinutes || 0,
    },
    topService: topService ? serviceCard(topService) : null,
    services: Array.isArray(services) ? services.map(serviceCard) : undefined,
    match: match
      ? {
          score: match.score,
          reasons: match.reasons || [],
          breakdown: match.breakdown || null,
        }
      : undefined,
  };
}

/** Full profile page payload. */
function profileDetail({ user, profile, rating, services, reviews, isSaved }) {
  return {
    ...workerCard({ user, profile, services }),
    portfolio: profile?.portfolio || [],
    languages: profile?.languages || [],
    links: profile?.links || {},
    rating: rating
      ? {
          distribution: rating.asWorker?.distribution || {},
          aspects: rating.asWorker?.aspects || {},
          trustScore: rating.trustScore || 0,
          asCustomer: rating.asCustomer || null,
        }
      : null,
    reviews: (reviews || []).map(reviewCard),
    verification: {
      isVerified: Boolean(user?.isVerified),
      method: user?.verificationMethod || 'NONE',
      verifiedAt: user?.verifiedAt || null,
    },
    memberSince: user?.createdAt || null,
    isSaved: Boolean(isSaved),
  };
}

function serviceCard(service) {
  if (!service) return null;
  return {
    id: id(service),
    title: service.title,
    description: service.description,
    category:
      service.category && typeof service.category === 'object'
        ? { id: id(service.category), name: service.category.name, slug: service.category.slug }
        : null,
    categorySlug: service.categorySlug || null,
    skills: service.skills || [],
    price: service.price || null,
    estimatedCompletion: service.estimatedCompletion || null,
    availability: service.availability || null,
    location: service.location || null,
    collegeVisibility: service.collegeVisibility,
    coverImageUrl: service.coverImageUrl || null,
    portfolio: service.portfolio || [],
    status: service.status,
    stats: service.stats || {},
    owner: userRef(service.owner),
    isDemo: Boolean(service.isDemo),
    createdAt: service.createdAt,
    match: service.match || undefined,
  };
}

function jobCard(job) {
  if (!job) return null;
  return {
    id: id(job),
    title: job.title,
    description: job.description,
    category:
      job.category && typeof job.category === 'object'
        ? { id: id(job.category), name: job.category.name, slug: job.category.slug }
        : null,
    categorySlug: job.categorySlug || null,
    requiredSkills: job.requiredSkills || [],
    budget: job.budget || null,
    deadline: job.deadline || null,
    preferredDate: job.preferredDate || null,
    preferredTime: job.preferredTime || null,
    durationHours: job.durationHours || null,
    urgency: job.urgency || 'medium',
    location: job.location || null,
    collegeVisibility: job.collegeVisibility,
    status: job.status,
    attachments: job.attachments || [],
    applicationCount: job.applicationCount || 0,
    viewCount: job.viewCount || 0,
    owner: userRef(job.owner),
    assignedWorker: job.assignedWorker ? userRef(job.assignedWorker) : null,
    college:
      job.college && typeof job.college === 'object'
        ? { id: id(job.college), name: job.college.name, city: job.college.city }
        : null,
    isDemo: Boolean(job.isDemo),
    createdAt: job.createdAt,
    hasApplied: job.hasApplied,
    myApplication: job.myApplication,
  };
}

function reviewCard(review) {
  if (!review) return null;
  return {
    id: id(review),
    rating: review.rating,
    comment: review.comment || null,
    aspects: review.aspects || {},
    endorsedSkills: review.endorsedSkills || [],
    direction: review.direction,
    reviewer: userRef(review.reviewer),
    reviewee: review.reviewee && typeof review.reviewee === 'object' ? userRef(review.reviewee) : null,
    service:
      review.service && typeof review.service === 'object'
        ? { id: id(review.service), title: review.service.title }
        : null,
    requestId: review.request ? String(id(review.request)) : null,
    isVisible: review.isVisible !== false,
    createdAt: review.createdAt,
  };
}

function requestCard(request, { viewerId } = {}) {
  if (!request) return null;
  const viewerIsWorker = viewerId && String(id(request.worker)) === String(viewerId);
  return {
    id: id(request),
    status: request.status,
    message: request.message || null,
    preferredDate: request.preferredDate || null,
    preferredTime: request.preferredTime || null,
    agreedPrice: request.agreedPrice || null,
    customer: userRef(request.customer),
    worker: userRef(request.worker),
    service:
      request.service && typeof request.service === 'object' ? serviceCard(request.service) : null,
    job: request.job && typeof request.job === 'object' ? jobCard(request.job) : null,
    conversationId: id(request.conversation),
    payment: request.payment && typeof request.payment === 'object' ? paymentCard(request.payment) : null,
    timeline: request.timeline || [],
    dispute: request.dispute?.isOpen ? request.dispute : null,
    source: request.source,
    matchScore: request.matchScore ?? null,
    respondedAt: request.respondedAt || null,
    deliveredAt: request.deliveredAt || null,
    completedAt: request.completedAt || null,
    reviewedByMe: viewerIsWorker ? request.reviewedByWorker : request.reviewedByCustomer,
    role: viewerId ? (viewerIsWorker ? 'WORKER' : 'CUSTOMER') : null,
    createdAt: request.createdAt,
  };
}

function paymentCard(payment) {
  if (!payment) return null;
  return {
    id: id(payment),
    amount: payment.amount,
    currency: payment.currency,
    platformFee: payment.platformFee,
    netAmount: payment.netAmount,
    status: payment.status,
    provider: payment.provider,
    isSimulated: payment.isSimulated,
    heldAt: payment.heldAt || null,
    releasedAt: payment.releasedAt || null,
    events: payment.events || [],
    createdAt: payment.createdAt,
  };
}

function applicationCard(application) {
  if (!application) return null;
  return {
    id: id(application),
    coverLetter: application.coverLetter,
    proposedPrice: application.proposedPrice ?? null,
    currency: application.currency || 'INR',
    availabilityNote: application.availabilityNote || null,
    status: application.status,
    matchScore: application.matchScore ?? null,
    applicant: userRef(application.applicant),
    applicantProfile: application.applicantProfile
      ? {
          headline: application.applicantProfile.headline,
          skills: (application.applicantProfile.skills || []).map((s) => s.name),
          stats: application.applicantProfile.stats,
        }
      : null,
    job: application.job && typeof application.job === 'object' ? jobCard(application.job) : null,
    service:
      application.service && typeof application.service === 'object'
        ? { id: id(application.service), title: application.service.title }
        : null,
    requestId: id(application.request),
    createdAt: application.createdAt,
  };
}

function messageCard(message) {
  if (!message) return null;
  return {
    id: id(message),
    conversationId: id(message.conversation),
    sender: typeof message.sender === 'object' ? userRef(message.sender) : id(message.sender),
    recipient: id(message.recipient),
    body: message.body || '',
    attachments: message.attachments || [],
    systemEvent: message.systemEvent || null,
    readAt: message.readAt || null,
    createdAt: message.createdAt,
  };
}

function conversationCard(conversation, viewerId) {
  if (!conversation) return null;
  const participants = (conversation.participants || []).map(userRef).filter(Boolean);
  const other = participants.find((p) => String(p.id) !== String(viewerId)) || null;
  const unreadMap = conversation.unread instanceof Map
    ? Object.fromEntries(conversation.unread)
    : conversation.unread || {};
  return {
    id: id(conversation),
    participants,
    otherUser: other,
    context: conversation.context
      ? {
          kind: conversation.context.kind,
          requestId: id(conversation.context.request),
          jobId: id(conversation.context.job),
          serviceId: id(conversation.context.service),
        }
      : null,
    lastMessage: conversation.lastMessage || null,
    unreadCount: Number(unreadMap[String(viewerId)] || 0),
    messageCount: conversation.messageCount || 0,
    isBlocked: (conversation.blockedBy || []).length > 0,
    updatedAt: conversation.updatedAt,
  };
}

module.exports = {
  userRef,
  workerCard,
  profileDetail,
  serviceCard,
  jobCard,
  reviewCard,
  requestCard,
  paymentCard,
  applicationCard,
  messageCard,
  conversationCard,
};
