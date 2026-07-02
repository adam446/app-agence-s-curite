const API_URL = import.meta.env.VITE_API_URL || "http://localhost:4000/api";

export type User = {
  id: string;
  name: string;
  email: string;
  role: "AGENT" | "SUPERVISOR" | "ADMIN";
  isActive?: boolean;
  suspendedAt?: string | null;
  suspendedUntil?: string | null;
  suspensionReason?: string | null;
  passwordSetAt?: string | null;
  createdAt?: string;
};

export type Session = {
  token: string;
  user: User;
};

export type RiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem("token");
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers
    }
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message || "Erreur API");
  }

  const text = await response.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

export function reportUrl(params: URLSearchParams) {
  return `${API_URL}/reports/pdf?${params.toString()}`;
}
