import { API_BASE_URL } from "../config/app.config";
import type { AuthUser, BucketKmlFile, HistoryEntry, ProjectInfo } from "../types/auth";

const TOKEN_STORAGE_KEY = "kml_gis_auth_token";

export function getStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors on restricted origins
  }
}

async function requestJson<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (!headers.has("Content-Type") && options.body && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new Error(`Cannot reach backend server (${API_BASE_URL}). Please ensure kml-gis-backend is running.`);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = data.message || data.error || `Request failed (${res.status})`;
    const err = new Error(message) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export interface LoginResponse {
  success: boolean;
  token: string;
  user: AuthUser;
  accessible_projects: ProjectInfo[];
}

export async function loginUser(identifier: string, password: string): Promise<LoginResponse> {
  const body = identifier.includes("@")
    ? { email: identifier.trim(), password }
    : { id: identifier.trim(), email: identifier.trim(), password };

  const res = await requestJson<LoginResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(body),
  });
  setStoredToken(res.token);
  return res;
}

export async function fetchSession(): Promise<{
  user: AuthUser;
  accessible_projects: ProjectInfo[];
}> {
  return requestJson("/api/auth/me");
}

export async function fetchProjectKmls(projectCode: string): Promise<{
  projectCode: string;
  projectName: string;
  bucket: string;
  folderPath: string;
  files: BucketKmlFile[];
}> {
  return requestJson(`/api/kml/files?projectCode=${encodeURIComponent(projectCode)}`);
}

export async function fetchProjectKmlContent(projectCode: string, gcsPathOrFileName: string): Promise<{
  projectCode: string;
  projectName: string;
  fileName: string;
  gcsPath: string;
  kmlContent: string;
}> {
  return requestJson(
    `/api/kml/file?projectCode=${encodeURIComponent(projectCode)}&path=${encodeURIComponent(gcsPathOrFileName)}`
  );
}

export async function saveProjectKml(payload: {
  projectCode: string;
  fileName: string;
  kmlContent: string;
  overwrite: boolean;
  featureCount: number;
  parcelName?: string;
  parcelId?: string;
}): Promise<{
  success: boolean;
  message: string;
  projectCode: string;
  projectName: string;
  bucket: string;
  fileName: string;
  gcsPath: string;
  size: number;
  statusSummary?: {
    totalCount: number;
    approvedCount: number;
    notApprovedCount: number;
    pendingCount: number;
  };
}> {
  return requestJson("/api/kml/save", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function deleteProjectKml(projectCode: string, gcsPathOrFileName: string): Promise<{
  success: boolean;
  message: string;
}> {
  return requestJson(
    `/api/kml/file?projectCode=${encodeURIComponent(projectCode)}&path=${encodeURIComponent(gcsPathOrFileName)}`,
    { method: "DELETE" }
  );
}

export async function fetchHistory(params: {
  projectCode?: string;
  scope?: "mine" | "all";
  actionType?: string;
  limit?: number;
} = {}): Promise<{ success: boolean; count: number; entries: HistoryEntry[] }> {
  const qs = new URLSearchParams();
  if (params.projectCode) qs.set("projectCode", params.projectCode);
  if (params.scope) qs.set("scope", params.scope);
  if (params.actionType) qs.set("actionType", params.actionType);
  if (params.limit) qs.set("limit", String(params.limit));
  const queryStr = qs.toString();
  return requestJson(`/api/history${queryStr ? `?${queryStr}` : ""}`);
}

export async function recordHistory(payload: {
  projectCode?: string | null;
  fileName?: string | null;
  parcelName?: string | null;
  parcelId?: string | null;
  actionType: string;
  details?: string | null;
  beforeValue?: string | null;
  afterValue?: string | null;
}): Promise<{ success: boolean; entry: HistoryEntry }> {
  return requestJson("/api/history", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
