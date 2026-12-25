import axios from "axios";

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://127.0.0.1:8000",
  timeout: 20000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("it-support-token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem("it-support-token");
      window.dispatchEvent(new Event("it-support:unauthorized"));
    }
    return Promise.reject(error);
  },
);

export function errorMessage(error) {
  const detail = error.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) return detail.map((item) => item.msg).join(" ");
  return error.message || "Something went wrong. Please try again.";
}
