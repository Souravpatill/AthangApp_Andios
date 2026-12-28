import type { UpdateMeInput, UserRole } from "@athang/shared";
import Constants from "expo-constants";
import { supabase } from "./supabase";

type ExtraConfig = {
  EXPO_PUBLIC_API_URL?: string;
};

const extra = (Constants.expoConfig?.extra ?? {}) as ExtraConfig;

const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL ||
  extra.EXPO_PUBLIC_API_URL ||
  "http://localhost:3000"
).replace(/\/+$/, "");

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export interface CustomerUser {
  id: string;
  email: string;
  phone: string | null;
  name: string;
  role: UserRole;
  walletBalance: string;
  isActive: boolean;
  createdAt: string;
}

export interface DefaultAddress {
  id: string;
  zoneId: string;
  zoneName: string;
  pincode: string;
  societyName: string;
  wing: string | null;
  flatNo: string;
  landmark: string | null;
  deliveryNote: string | null;
  isDefault: boolean;
}

export interface MeResponse {
  user: CustomerUser;
  defaultAddress: DefaultAddress | null;
}

export interface ServiceabilityZone {
  id: string;
  name: string;
  pincode: string;
}

export interface ServiceabilityResponse {
  pincode: string;
  serviceable: boolean;
  zones: ServiceabilityZone[];
}

async function apiFetch<T>(
  path: string,
  options: RequestInit & { requireAuth?: boolean } = {}
): Promise<T> {
  const { requireAuth = true, headers: customHeaders, ...rest } = options;

  const headers = new Headers(customHeaders);
  if (rest.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  if (requireAuth) {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.access_token) {
      throw new ApiError(401, "Session expired. Please sign in again.");
    }
    headers.set("Authorization", `Bearer ${session.access_token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      headers,
    });
  } catch {
    throw new ApiError(
      0,
      "Unable to reach Athang server. Please check your connection."
    );
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new ApiError(
      response.status || 500,
      response.ok
        ? "Unexpected non-JSON response from server."
        : `Request failed with status ${response.status}.`
    );
  }

  if (!response.ok) {
    const errObj = data as { error?: string } | null;
    throw new ApiError(
      response.status,
      errObj?.error || `Request failed with status ${response.status}.`
    );
  }

  return data as T;
}

export function fetchMe(): Promise<MeResponse> {
  return apiFetch<MeResponse>("/api/me", { method: "GET" });
}

export function updateMe(payload: UpdateMeInput): Promise<MeResponse> {
  return apiFetch<MeResponse>("/api/me", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function checkServiceability(
  pincode: string
): Promise<ServiceabilityResponse> {
  const query = encodeURIComponent(pincode.trim());
  return apiFetch<ServiceabilityResponse>(
    `/api/serviceability?pincode=${query}`,
    {
      method: "GET",
      requireAuth: false,
    }
  );
}
