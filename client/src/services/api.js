import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('vcc_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const isLoginCall = error.config?.url?.includes('/auth/login');

    if (status === 401 && !isLoginCall) {
      localStorage.removeItem('vcc_token');
      localStorage.removeItem('vcc_user');
      if (window.location.pathname !== '/login') {
        window.dispatchEvent(new Event('vcc:unauthorized'));
      }
    }
    return Promise.reject(error);
  }
);

export default api;
