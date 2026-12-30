import { API_CONFIG } from '../config/api';
import { secureGetItem } from '../utils/security';

const SECURE_JWT_KEY = 'next19_api_jwt_v1';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T = any>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    auth?: boolean;
    tokenOverride?: string;
  } = {}
): Promise<T> {
  const { method = 'GET', body, auth = true, tokenOverride } = options;

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (auth) {
    const token = tokenOverride ?? (await secureGetItem(SECURE_JWT_KEY));
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), API_CONFIG.timeoutMs);

  try {
    const res = await fetch(`${API_CONFIG.baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      if (res.ok) {
        throw new ApiError('Unexpected server response format.', res.status);
      }
      json = null;
    }

    if (!res.ok) {
      throw new ApiError(
        json?.error || `Request failed (${res.status})`,
        res.status
      );
    }

    return json as T;
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new ApiError('Server request timed out. Check your connection.', 408);
    }
    if (err instanceof ApiError) throw err;
    throw new ApiError('Could not reach the server. Check HTTPS/network.', 0);
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  health: () =>
    apiRequest<{
      status: string;
      db: string;
      rlsEnforced?: boolean;
      paymentsEnabled?: boolean;
      uptimeSeconds: number;
    }>('/health', { auth: false }),

  // Auth (Email OTP primary via Resend, phone fallback supported)
  requestOtp: (identifier: string, purpose: 'login' | 'register') => {
    const trimmed = identifier.trim();
    const body = trimmed.includes('@')
      ? { email: trimmed.toLowerCase(), purpose }
      : { phone: trimmed, purpose };
    return apiRequest<{
      ok: boolean;
      channel?: 'email' | 'sms';
      maskedTarget?: string;
      cooldownSeconds?: number;
      rolePreview?: string;
      sandboxOtp?: string;
    }>('/v1/auth/otp/request', {
      method: 'POST',
      auth: false,
      body,
    });
  },

  verifyOtp: (identifier: string, code: string) => {
    const trimmed = identifier.trim();
    const body = trimmed.includes('@')
      ? { email: trimmed.toLowerCase(), code }
      : { phone: trimmed, code };
    return apiRequest<{
      ok: boolean;
      token: string;
      session: {
        authenticated: boolean;
        phone: string;
        email?: string;
        role: 'superadmin' | 'admin' | 'collector';
        tenantId?: string;
        collectorId?: string;
        signedInAt: string;
      };
    }>('/v1/auth/otp/verify', {
      method: 'POST',
      auth: false,
      body,
    });
  },

  registerIsp: (payload: Record<string, unknown>) =>
    apiRequest<{
      ok: boolean;
      token: string;
      tenantId: string;
      mandateId: string;
    }>('/v1/auth/register', {
      method: 'POST',
      auth: false,
      body: payload,
    }),

  // Workspace
  fetchWorkspace: (tokenOverride?: string) =>
    apiRequest('/v1/workspace', { tokenOverride }),

  fetchActivity: (params?: { limit?: number; actor?: string }) => {
    const qs = new URLSearchParams();
    if (params?.limit) qs.set('limit', String(params.limit));
    if (params?.actor) qs.set('actor', params.actor);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<{ ok: boolean; auditLogs: any[] }>(`/v1/activity${suffix}`);
  },

  updateSettings: (patch: Record<string, unknown>) =>
    apiRequest('/v1/settings', { method: 'PATCH', body: patch }),

  // Customers & Billing
  createCustomer: (payload: Record<string, unknown>) =>
    apiRequest('/v1/customers', { method: 'POST', body: payload }),

  updateCustomer: (id: string, patch: Record<string, unknown>) =>
    apiRequest(`/v1/customers/${id}`, { method: 'PATCH', body: patch }),

  deleteCustomer: (id: string) =>
    apiRequest(`/v1/customers/${id}`, { method: 'DELETE' }),

  fetchCustomerBills: (customerId: string, months = 12) =>
    apiRequest<{
      ok: boolean;
      customerId: string;
      months: number;
      bills: any[];
    }>(`/v1/customers/${customerId}/bills?months=${months}`),

  payCustomer: (
    id: string,
    body: {
      mode: 'online' | 'offline';
      amountOverride?: number;
      termMonthsOverride?: number;
    }
  ) => apiRequest(`/v1/customers/${id}/pay`, { method: 'POST', body }),

  unpayCustomer: (id: string) =>
    apiRequest(`/v1/customers/${id}/unpay`, { method: 'POST' }),

  recordAdvance: (
    id: string,
    body: { amount: number; mode: 'online' | 'offline'; note?: string }
  ) => apiRequest(`/v1/customers/${id}/advance`, { method: 'POST', body }),

  updateFollowUp: (
    id: string,
    body: { followUpDate?: string | null; followUpNote?: string | null }
  ) => apiRequest(`/v1/customers/${id}/follow-up`, { method: 'POST', body }),

  markReminderSent: (id: string, includeQr: boolean) =>
    apiRequest(`/v1/customers/${id}/mark-reminder`, {
      method: 'POST',
      body: { includeQr },
    }),

  markBillSent: (id: string) =>
    apiRequest(`/v1/bills/${id}/mark-sent`, { method: 'POST' }),

  // Collectors
  createCollector: (payload: Record<string, unknown>) =>
    apiRequest('/v1/collectors', { method: 'POST', body: payload }),

  updateCollector: (id: string, patch: Record<string, unknown>) =>
    apiRequest(`/v1/collectors/${id}`, { method: 'PATCH', body: patch }),

  settleCollector: (id: string, amount: number, note?: string) =>
    apiRequest(`/v1/collectors/${id}/settle`, {
      method: 'POST',
      body: { amount, note },
    }),

  // Plans & Areas
  createPlan: (payload: Record<string, unknown>) =>
    apiRequest('/v1/plans', { method: 'POST', body: payload }),

  updatePlan: (id: string, patch: Record<string, unknown>) =>
    apiRequest(`/v1/plans/${id}`, { method: 'PATCH', body: patch }),

  deletePlan: (id: string) =>
    apiRequest(`/v1/plans/${id}`, { method: 'DELETE' }),

  createArea: (name: string, code: string) =>
    apiRequest('/v1/areas', { method: 'POST', body: { name, code } }),

  deleteArea: (id: string) =>
    apiRequest(`/v1/areas/${id}`, { method: 'DELETE' }),

  // Super Admin
  fetchAdminTenants: (tokenOverride?: string) =>
    apiRequest('/v1/admin/tenants', { tokenOverride }),

  createAdminTenant: (payload: {
    businessName: string;
    ownerName: string;
    ownerEmail: string;
    ownerPhone: string;
    city?: string;
    durationMonths: 1 | 3 | 6 | 12;
    gstEnabled?: boolean;
    gstin?: string;
    adminNotes?: string;
  }) => apiRequest('/v1/admin/tenants', { method: 'POST', body: payload }),

  fetchTenantWorkspaceAdmin: (tenantId: string) =>
    apiRequest(`/v1/admin/tenants/${tenantId}/workspace`),

  updateAdminTenant: (
    tenantId: string,
    patch: {
      status?: string;
      renewalDate?: string;
      addMonths?: 1 | 3 | 6 | 12;
      adminNotes?: string;
    }
  ) =>
    apiRequest(`/v1/admin/tenants/${tenantId}`, {
      method: 'PATCH',
      body: patch,
    }),

  deleteAdminTenant: (tenantId: string) =>
    apiRequest(`/v1/admin/tenants/${tenantId}`, { method: 'DELETE' }),

  updatePlatformSettings: (payload: {
    platformName?: string;
    upiId?: string;
    upiPayeeName?: string;
    whatsapp?: string;
  }) =>
    apiRequest<{ ok: boolean; platformBilling: any }>(
      '/v1/admin/platform-settings',
      { method: 'PATCH', body: payload }
    ),
};

export { SECURE_JWT_KEY };
