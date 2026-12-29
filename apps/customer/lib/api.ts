import type {
  CreateSubscriptionInput,
  SubscriptionFrequency,
  SubscriptionOverrideInput,
  SubscriptionStatus,
  UpdateMeInput,
  UpdateSubscriptionInput,
  UserRole,
} from "@athang/shared";
import Constants from "expo-constants";
import { supabase } from "./supabase";

type ExtraConfig = {
  EXPO_PUBLIC_API_URL?: string;
};

const extra = (Constants.expoConfig?.extra ?? {}) as ExtraConfig;

export const API_BASE_URL = (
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
  email: string | null;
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

export type ProductCategory = "milk" | "ghee" | "butter";

export interface ProductItem {
  id: string;
  name: string;
  category: ProductCategory;
  unitLabel: string;
  price: string;
  isSubscriptionEligible: boolean;
  inStock: boolean;
}

export interface ProductsResponse {
  products: ProductItem[];
}

export interface SubscriptionItem {
  id: string;
  userId: string;
  productId: string;
  addressId: string;
  quantity: number;
  frequency: SubscriptionFrequency;
  customDays: number[] | null;
  status: SubscriptionStatus;
  pauseFrom: string | null;
  pauseTo: string | null;
  startDate: string;
  product: {
    id: string;
    name: string;
    category: ProductCategory;
    unitLabel: string;
    price: string;
    inStock: boolean;
  };
  address: {
    id: string;
    societyName: string;
    wing: string | null;
    flatNo: string;
    zoneName: string;
    pincode: string;
  };
}

export interface SubscriptionOverrideItem {
  id: string;
  subscriptionId: string;
  deliveryDate: string;
  overrideQuantity: number;
}

export interface CutoffInfo {
  serverTimeIST: string;
  todayDate: string;
  tomorrowDate: string;
  isTomorrowEditable: boolean;
  earliestEditableDate: string;
}

export interface SubscriptionsResponse {
  subscriptions: SubscriptionItem[];
  overrides: SubscriptionOverrideItem[];
  cutoff: CutoffInfo;
}

export type WalletTxType =
  | "credit_manual"
  | "debit_delivery"
  | "refund"
  | "credit_razorpay";

export interface WalletTransactionItem {
  id: string;
  orderId: string | null;
  type: WalletTxType;
  amount: string;
  paymentRef: string | null;
  note: string | null;
  createdAt: string;
}

export interface TransactionsResponse {
  walletBalance: string;
  transactions: WalletTransactionItem[];
}

export interface CreateRazorpayOrderResponse {
  orderId: string;
  amountPaise: number;
  currency: string;
  keyId: string;
  upiOnly: boolean;
  checkoutPath: string;
}

export interface VerifyRazorpayPaymentInput {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

export interface VerifyRazorpayPaymentResponse {
  ok: boolean;
  walletBalance: string;
  alreadyProcessed: boolean;
  amountPaise: number;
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

export function fetchProducts(): Promise<ProductsResponse> {
  return apiFetch<ProductsResponse>("/api/products", {
    method: "GET",
    requireAuth: false,
  });
}

export function fetchSubscriptions(
  includeCancelled = false
): Promise<SubscriptionsResponse> {
  const suffix = includeCancelled ? "?includeCancelled=true" : "";
  return apiFetch<SubscriptionsResponse>(`/api/subscriptions${suffix}`, {
    method: "GET",
  });
}

export function createSubscription(
  payload: CreateSubscriptionInput
): Promise<{ subscription: unknown }> {
  return apiFetch<{ subscription: unknown }>("/api/subscriptions", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateSubscription(
  id: string,
  payload: UpdateSubscriptionInput
): Promise<{ subscription: unknown }> {
  return apiFetch<{ subscription: unknown }>(`/api/subscriptions/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function cancelSubscription(
  id: string
): Promise<{ subscription: unknown }> {
  return apiFetch<{ subscription: unknown }>(`/api/subscriptions/${id}`, {
    method: "DELETE",
  });
}

export function upsertSubscriptionOverride(
  subscriptionId: string,
  payload: SubscriptionOverrideInput
): Promise<{ override: SubscriptionOverrideItem }> {
  return apiFetch<{ override: SubscriptionOverrideItem }>(
    `/api/subscriptions/${subscriptionId}/override`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    }
  );
}

export function fetchMyTransactions(
  limit = 50
): Promise<TransactionsResponse> {
  return apiFetch<TransactionsResponse>(
    `/api/me/transactions?limit=${encodeURIComponent(String(limit))}`,
    { method: "GET" }
  );
}

export function createRazorpayOrder(
  amountPaise: number,
  returnUrl?: string
): Promise<CreateRazorpayOrderResponse> {
  return apiFetch<CreateRazorpayOrderResponse>("/api/payments/razorpay/order", {
    method: "POST",
    body: JSON.stringify(
      returnUrl ? { amountPaise, returnUrl } : { amountPaise }
    ),
  });
}

export function verifyRazorpayPayment(
  payload: VerifyRazorpayPaymentInput
): Promise<VerifyRazorpayPaymentResponse> {
  return apiFetch<VerifyRazorpayPaymentResponse>(
    "/api/payments/razorpay/verify",
    {
      method: "POST",
      body: JSON.stringify({
        razorpayOrderId: payload.razorpay_order_id,
        razorpayPaymentId: payload.razorpay_payment_id,
        razorpaySignature: payload.razorpay_signature,
      }),
    }
  );
}
