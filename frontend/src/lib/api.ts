import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  withCredentials: true,
});

export const searchApi = {
  aiSearch: (query: string) => api.post('/search/ai', { query }),
};

export default api;
