import axios from 'axios';
import { auth } from '../firebase';

const api = axios.create({
  baseURL: '/api',
});

api.interceptors.request.use(async (config) => {
  const currentUser = auth.currentUser;
  if (currentUser) {
    const idToken = await currentUser.getIdToken();
    config.headers.Authorization = `Bearer ${idToken}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 401) {
      window.dispatchEvent(new CustomEvent('vyroxis:unauthorized'));
    }
    return Promise.reject(error);
  }
);

export function downloadSampleFile(format) {
  const link = document.createElement('a');
  link.href = `/api/uploads/sample/${format}`;
  link.setAttribute('download', `vyroxis_sample_logs.${format}`);
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export default api;
