import axios from 'axios';
import { API_BASE_URL } from './config/api';

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json'
  }
});

// Interceptor Request: Menambahkan Token Bearer ke setiap permintaan
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  const isLoginRequest = config.url?.replace(/\/+$/, '').endsWith('/login');
  if (token && !isLoginRequest) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Interceptor Response: Menangani error 401 (Unauthorized)
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const dariLogin = error.config?.url?.endsWith('/login');
    if (error.response?.status === 401 && !dariLogin) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.location.reload();
    }
    return Promise.reject(error);
  }
);

// Ambil pesan error paling informatif dari respons Laravel
export const pesanError = (err, cadangan) => {
  const data = err.response?.data;
  if (data?.errors) return Object.values(data.errors).flat()[0];
  return data?.message || cadangan;
};

export default api;
