const configuredApiUrl = (import.meta.env.VITE_API_BASE_URL || "").trim();
export const API_BASE_URL = (configuredApiUrl || "/api").replace(/\/+$/, "");

export const getAuthHeader = () => {
  const token = localStorage.getItem("token");
  return {
    "Content-Type": "application/json",
    Accept: "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};