import axios from 'axios';
import { signOut } from 'firebase/auth';
import { auth } from '../firebase';

const api = axios.create({
  baseURL: '/api',
});

let handlingUnauthorized = false;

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
  async (error) => {
    const status = error?.response?.status;
    const url = String(error?.config?.url || '');
    if (status === 401 && !url.includes('/auth/logout') && !handlingUnauthorized) {
      handlingUnauthorized = true;
      try {
        if (auth.currentUser) {
          await signOut(auth).catch(() => {});
        }
        window.dispatchEvent(new CustomEvent('vyroxis:unauthorized'));
      } finally {
        setTimeout(() => {
          handlingUnauthorized = false;
        }, 1000);
      }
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
