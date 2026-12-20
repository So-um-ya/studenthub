import axios from 'axios';

let accessToken: string | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  withCredentials: true,
});

api.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

export const searchApi = {
  aiSearch: (query: string) => api.post('/search/ai', { query }),
  parseQuery: (query: string) => api.post('/search/parse', { query }),
};

export const servicesApi = {
  list: (params?: Record<string, unknown>) => api.get('/services', { params }),
  mine: () => api.get('/services/mine'),
  create: (payload: {
    title: string;
    description: string;
    category: string;
    skills: string[];
    price: { amount: number; currency?: string; type: 'HOURLY' | 'FIXED' | 'NEGOTIABLE' };
  }) => api.post('/services', payload),
  setStatus: (id: string, status: 'ACTIVE' | 'PAUSED') =>
    api.patch(`/services/${id}/status`, { status }),
  archive: (id: string) => api.delete(`/services/${id}`),
};

export const requestsApi = {
  list: (params?: { role?: 'CUSTOMER' | 'WORKER'; status?: string }) =>
    api.get('/requests', { params }),
  create: (payload: {
    serviceId: string;
    message: string;
    proposedPrice?: number;
    source?: 'AI_SEARCH' | 'BROWSE' | 'RECOMMENDATION' | 'DIRECT';
  }) => api.post('/requests', payload),
  transition: (
    id: string,
    action: 'accept' | 'reject' | 'start' | 'deliver' | 'complete' | 'cancel',
    body?: Record<string, unknown>
  ) => api.post(`/requests/${id}/${action}`, body ?? {}),
};

export const jobsApi = {
  list: (params?: Record<string, unknown>) => api.get('/jobs', { params }),
  mine: () => api.get('/jobs/mine'),
  create: (payload: {
    title: string;
    description: string;
    category?: string;
    skills?: string[];
    budget?: { min?: number; max?: number; isNegotiable?: boolean };
  }) => api.post('/jobs', payload),
  apply: (jobId: string, payload: { coverLetter: string; proposedPrice?: number }) =>
    api.post(`/jobs/${jobId}/applications`, payload),
};

export const messagesApi = {
  unread: () => api.get('/messages/unread'),
  conversations: () => api.get('/messages/conversations'),
  openConversation: (payload: {
    recipientId: string;
    serviceId?: string;
    jobId?: string;
    requestId?: string;
  }) => api.post('/messages/conversations', payload),
  messages: (conversationId: string) =>
    api.get(`/messages/conversations/${conversationId}/messages`),
  sendMessage: (conversationId: string, text: string) =>
    api.post(`/messages/conversations/${conversationId}/messages`, { text }),
};

export const reviewsApi = {
  pending: () => api.get('/reviews/pending'),
  create: (payload: { requestId: string; rating: number; comment: string }) =>
    api.post('/reviews', payload),
};

export const usersApi = {
  getProfile: (id: string) => api.get(`/users/${id}`),
  getReviews: (id: string) => api.get(`/users/${id}/reviews`),
  updateMe: (payload: Record<string, unknown>) => api.patch('/users/me', payload),
  toggleSave: (id: string) => api.post(`/users/${id}/save`),
  listSaved: () => api.get('/users/me/saved'),
};

export default api;
