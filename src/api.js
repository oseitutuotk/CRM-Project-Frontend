// Native Fetch API client for MicroPhoenix CRM

export const getApiBaseUrl = () => {
  const custom = localStorage.getItem('microphoenix_api_url');
  if (custom && (custom.includes('devtunnels.ms') || custom.includes('http://') || custom.includes('https://'))) {
    localStorage.removeItem('microphoenix_api_url');
    return '';
  }
  return custom || '';
};

export const setApiBaseUrl = (url) => {
  if (!url || url.includes('devtunnels.ms')) {
    localStorage.removeItem('microphoenix_api_url');
  } else {
    localStorage.setItem('microphoenix_api_url', url);
  }
};

export const getAuthToken = () => {
  return localStorage.getItem('microphoenix_token');
};

export const setAuthSession = (session) => {
  if (session && session.accessToken) {
    localStorage.setItem('microphoenix_token', session.accessToken);
    localStorage.setItem('microphoenix_user', JSON.stringify(session));
  } else {
    localStorage.removeItem('microphoenix_token');
    localStorage.removeItem('microphoenix_user');
  }
};

export const getCurrentUser = () => {
  const user = localStorage.getItem('microphoenix_user');
  return user ? JSON.parse(user) : null;
};

// Generic fetch wrapper using native fetch.
// Returns { ok, status, data, error }. Failures also have:
//   message - the backend's own { message } text, or null (unlike `error`, never a raw response body)
//   reason  - when status is 0: 'timeout' | 'cancelled' | 'network' | 'invalid-response'
// `signal` and `timeoutMs` are optional and also cover reading the response body.
async function request(path, { signal, timeoutMs, ...options } = {}) {
  const baseUrl = getApiBaseUrl();
  const token = getAuthToken();
  const isFormData = options.body instanceof FormData;

  const headers = {
    // For FormData, the browser sets Content-Type itself so it can add the multipart boundary.
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    'X-Tunnel-Skip-Anti-Abuse-Page': 'true',
    ...(options.headers || {}),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const url = baseUrl ? `${baseUrl.replace(/\/$/, '')}${path}` : path;

  // The first abort() wins, so controller.signal.reason says why the request stopped.
  const controller = new AbortController();
  const cancel = () => controller.abort('cancelled');
  if (signal?.aborted) cancel();
  signal?.addEventListener('abort', cancel);
  const timer = timeoutMs ? setTimeout(() => controller.abort('timeout'), timeoutMs) : null;

  try {
    const response = await fetch(url, {
      cache: 'no-store',
      ...options,
      headers,
      signal: controller.signal,
    });

    const contentType = response.headers.get('content-type') || '';
    let responseData = null;

    if (contentType.includes('application/json')) {
      try {
        responseData = await response.json();
      } catch (err) {
        // An error response with an empty or broken body still has a useful status.
        if (response.ok || controller.signal.aborted) throw err;
      }
    } else {
      responseData = await response.text();
    }

    if (!response.ok) {
      // Only if this token is still in use: a late 401 for an old token mustn't end a new session.
      if (response.status === 401 && token && token === getAuthToken() && !path.includes('/auth/login')) {
        setAuthSession(null);
        // Cancelable so the redemption form can stay open and ask the admin to sign in again.
        window.dispatchEvent(new CustomEvent('microphoenix:unauthorized', { cancelable: true }));
      }

      let errorMessage = 'Request failed';
      if (responseData && typeof responseData === 'object') {
        errorMessage = responseData.message || responseData.title || JSON.stringify(responseData);
      } else if (typeof responseData === 'string' && responseData.trim()) {
        errorMessage = responseData;
      } else {
        errorMessage = `HTTP ${response.status}: ${response.statusText}`;
      }
      const message = typeof responseData?.message === 'string' ? responseData.message : null;
      // Per-field problems, as { fieldName: message }, when the backend sends them.
      const fieldErrors =
        responseData?.errors && typeof responseData.errors === 'object' && !Array.isArray(responseData.errors)
          ? responseData.errors
          : null;
      return { ok: false, status: response.status, error: errorMessage, data: null, message, fieldErrors };
    }

    return { ok: true, status: response.status, data: responseData, error: null };
  } catch (err) {
    let reason = err instanceof SyntaxError ? 'invalid-response' : 'network';
    if (controller.signal.aborted) reason = controller.signal.reason;

    if (reason !== 'cancelled') {
      // JSON parse errors can quote the response, so don't log them for form uploads (personal data).
      console.error(`API Error on ${url}:`, isFormData ? reason : err);
    }
    return {
      ok: false,
      status: 0,
      error: `Unable to connect to MicroPhoenix service. Please verify connectivity and try again.`,
      data: null,
      message: null,
      reason,
    };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

// Authentication Endpoints
export const authApi = {
  login: async (email, password) => {
    return request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },
  register: async ({ lastName, otherNames, email, phoneNumber, password, role = 0 }) => {
    return request('/api/users', {
      method: 'POST',
      body: JSON.stringify({
        lastName,
        otherNames,
        email,
        phoneNumber,
        password,
        role: Number(role),
      }),
    });
  },
};

// Corporate Clients (Employers / Companies) Endpoints
export const clientsApi = {
  getAll: async () => request('/api/clients'),
  getById: async (petraId) => request(`/api/clients/${encodeURIComponent(petraId)}`),
  create: async ({ name, phone, email, companyContact }) => {
    return request('/api/clients', {
      method: 'POST',
      body: JSON.stringify({ name, phone, email, companyContact }),
    });
  },
  update: async (petraId, { name, phone, email, companyContact }) => {
    return request(`/api/clients/${encodeURIComponent(petraId)}`, {
      method: 'PUT',
      body: JSON.stringify({ name, phone, email, companyContact }),
    });
  },
  delete: async (petraId) => {
    return request(`/api/clients/${encodeURIComponent(petraId)}`, {
      method: 'DELETE',
    });
  },
  getCustomers: async (petraId, includeInactive = false) => {
    const query = includeInactive ? '?includeInactive=true' : '';
    return request(`/api/clients/${encodeURIComponent(petraId)}/customers${query}`);
  },
  getSchemes: async (petraId) => request(`/api/clients/${encodeURIComponent(petraId)}/schemes`),
};

// Customers (Individual Contributors / Employees) Endpoints
export const customersApi = {
  getAll: async (clientPetraId) => {
    const query = clientPetraId ? `?clientPetraId=${encodeURIComponent(clientPetraId)}` : '';
    return request(`/api/customers${query}`);
  },
  getById: async (petraId) => request(`/api/customers/${encodeURIComponent(petraId)}`),
  getByPensionNumber: async (pensionNumber) => request(`/api/customers/by-pension-number/${encodeURIComponent(pensionNumber)}`),
  create: async ({ name, phone, email, address, clientPetraID }) => {
    return request('/api/customers', {
      method: 'POST',
      body: JSON.stringify({
        name,
        phone,
        email,
        address: address || '',
        clientPetraID: clientPetraID || null,
      }),
    });
  },
  update: async (petraId, { name, phone, email, address }) => {
    return request(`/api/customers/${encodeURIComponent(petraId)}`, {
      method: 'PUT',
      body: JSON.stringify({
        name,
        phone,
        email,
        address: address || '',
      }),
    });
  },
  delete: async (petraId) => {
    return request(`/api/customers/${encodeURIComponent(petraId)}`, {
      method: 'DELETE',
    });
  },
  getEmployments: async (petraId) => request(`/api/customers/${encodeURIComponent(petraId)}/employments`),
  addEmployment: async (petraId, { clientPetraID, startDate }) => {
    return request(`/api/customers/${encodeURIComponent(petraId)}/employments`, {
      method: 'POST',
      body: JSON.stringify({
        clientPetraID,
        startDate: startDate || new Date().toISOString(),
      }),
    });
  },
  endEmployment: async (petraId, employmentId, { endDate } = {}) => {
    return request(`/api/customers/${encodeURIComponent(petraId)}/employments/${employmentId}/end`, {
      method: 'POST',
      body: JSON.stringify({
        endDate: endDate || new Date().toISOString(),
      }),
    });
  },
  getEnrollments: async (petraId) => request(`/api/customers/${encodeURIComponent(petraId)}/enrollments`),
  enroll: async (petraId, { schemeId }) => {
    return request(`/api/customers/${encodeURIComponent(petraId)}/enrollments`, {
      method: 'POST',
      body: JSON.stringify({
        schemeId: Number(schemeId),
      }),
    });
  },
  addContribution: async (petraId, { schemeId, amount, clientPetraID }) => {
    return request(`/api/customers/${encodeURIComponent(petraId)}/contributions`, {
      method: 'POST',
      body: JSON.stringify({
        schemeId: Number(schemeId),
        amount: Number(amount),
        clientPetraID: clientPetraID || null,
      }),
    });
  },
  getContributions: async (petraId, { page = 1, pageSize = 50, schemeId, source } = {}) => {
    const params = new URLSearchParams();
    params.set('page', page);
    params.set('pageSize', pageSize);
    if (schemeId) params.set('schemeId', schemeId);
    if (source) params.set('source', source);
    return request(`/api/customers/${encodeURIComponent(petraId)}/contributions?${params.toString()}`);
  },
  getRedemptions: async (petraId, { schemeId } = {}) => {
    const query = schemeId ? `?schemeId=${encodeURIComponent(schemeId)}` : '';
    return request(`/api/customers/${encodeURIComponent(petraId)}/redemptions${query}`);
  },
  migrateScheme: async (petraId, { sourceSchemeId, targetSchemeId }) => {
    return request(`/api/customers/${encodeURIComponent(petraId)}/migrate`, {
      method: 'POST',
      body: JSON.stringify({
        sourceSchemeId: Number(sourceSchemeId),
        targetSchemeId: Number(targetSchemeId),
      }),
    });
  },
};

// Users / System Accounts Endpoints
export const usersApi = {
  getAll: async () => request('/api/users'),
  getById: async (id) => request(`/api/users/${id}`),
  getUserEnrollments: async (userId) => request(`/api/users/${userId}/enrollments`),
};

// Pension Schemes Endpoints
export const schemesApi = {
  getAll: async (clientPetraId) => {
    const query = clientPetraId ? `?clientPetraId=${encodeURIComponent(clientPetraId)}` : '';
    return request(`/api/schemes${query}`);
  },
  getById: async (id) => request(`/api/schemes/${id}`),
  create: async ({ name, code, description, tier, clientPetraID }) => {
    return request('/api/schemes', {
      method: 'POST',
      body: JSON.stringify({
        name,
        code,
        description,
        tier: Number(tier),
        clientPetraID: clientPetraID || null,
      }),
    });
  },
  getNavHistory: async (schemeId) => request(`/api/schemes/${schemeId}/nav`),
  createNav: async (schemeId, { unitPrice, effectiveDate }) => {
    return request(`/api/schemes/${schemeId}/nav`, {
      method: 'POST',
      body: JSON.stringify({
        unitPrice: Number(unitPrice),
        effectiveDate: effectiveDate || new Date().toISOString(),
      }),
    });
  },
  delete: async (id) => {
    return request(`/api/schemes/${id}`, {
      method: 'DELETE',
    });
  },
};

// Enrollments & Transactions Endpoints
export const enrollmentsApi = {
  getAll: async () => request('/api/enrollments'),
  create: async ({ userId, schemeId }) => {
    return request('/api/enrollments', {
      method: 'POST',
      body: JSON.stringify({
        userId,
        schemeId: Number(schemeId),
      }),
    });
  },
  getById: async (id) => request(`/api/enrollments/${id}`),
  addContribution: async (id, amount) => {
    return request(`/api/enrollments/${id}/contributions`, {
      method: 'POST',
      body: JSON.stringify({
        amount: Number(amount),
      }),
    });
  },
  addRedemption: async (id, amount) => {
    return request(`/api/enrollments/${id}/redemptions`, {
      method: 'POST',
      body: JSON.stringify({
        amount: Number(amount),
      }),
    });
  },
};

// Redemption form reading. This only reads the file: it never saves anything.
const EXTRACT_TIMEOUT_MS = 150_000;

function describeExtractError({ status, message, reason }) {
  if (reason === 'cancelled') return 'Reading was cancelled.';
  if (reason === 'timeout') return 'Reading the form took too long. Try again, or enter the details manually.';
  if (reason === 'network') return 'Could not reach the server to read the form. Check your connection and try again, or enter the details manually.';
  if (status === 401) return "Your session had expired, so the form wasn't read. Once you've signed in again, try reading it again.";
  if (status === 403) return 'Only admins can read redemption forms.';
  // Only the backend's { message } is safe to show: other bodies may be proxy HTML.
  if (message) return message;
  if (status === 400) return "The file couldn't be read. Try a different file, or enter the details manually.";
  if (status === 413) return 'The file is larger than 10 MB.';
  if (status === 404 || status === 405) return "Form reading isn't available on this server. Enter the details manually.";
  if (status === 502) return 'The form reader is unavailable. Enter the details manually or try again later.';
  if (status === 503) return 'The form reader is busy or not set up. Try again in a moment, or enter the details manually.';
  if (status === 504) return 'Reading the form took too long. Try again, or enter the details manually.';
  return "The form couldn't be read. Enter the details manually or try again later.";
}

export const redemptionsApi = {
  extract: async (file, { signal } = {}) => {
    const body = new FormData();
    body.append('file', file);

    let res = await request('/api/redemptions/extract', {
      method: 'POST',
      body,
      signal,
      timeoutMs: EXTRACT_TIMEOUT_MS,
    });

    // For example, a tunnel or proxy page returned with status 200.
    const draft = res.data?.redemption;
    if (res.ok && (!draft || typeof draft !== 'object' || Array.isArray(draft))) {
      res = { ok: false, status: 0, data: null, message: null, reason: 'invalid-response' };
    }
    return res.ok ? res : { ...res, error: describeExtractError(res) };
  },
};

// Redemption requests (the Phoenix-style "New Redemption Request" page). Admins only.
export const redemptionRequestsApi = {
  getOptions: async () => request('/api/redemption-requests/options'),
  getAll: async ({ status, customerPetraId } = {}) => {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (customerPetraId) params.set('customerPetraId', customerPetraId);
    const query = params.toString();
    return request(`/api/redemption-requests${query ? `?${query}` : ''}`);
  },
  getById: async (id) => request(`/api/redemption-requests/${id}`),
  // `data` is the request as an object; `files` are the attachments (File objects).
  create: async (data, files, { signal } = {}) => {
    const body = new FormData();
    body.append('data', JSON.stringify(data));
    files.forEach((file) => body.append('files', file, file.name));
    return request('/api/redemption-requests', { method: 'POST', body, signal, timeoutMs: 120_000 });
  },
  getPayoutAccounts: async (customerPetraId) =>
    request(`/api/customers/${encodeURIComponent(customerPetraId)}/payout-accounts`),
  // Downloads an attachment with the session's token and saves it under its own file name.
  downloadAttachment: async (requestId, attachment) => {
    const baseUrl = getApiBaseUrl();
    const path = `/api/redemption-requests/${requestId}/attachments/${attachment.id}`;
    const url = baseUrl ? `${baseUrl.replace(/\/$/, '')}${path}` : path;
    try {
      const response = await fetch(url, {
        cache: 'no-store',
        headers: {
          'X-Tunnel-Skip-Anti-Abuse-Page': 'true',
          ...(getAuthToken() ? { Authorization: `Bearer ${getAuthToken()}` } : {}),
        },
      });
      if (!response.ok) return { ok: false, status: response.status };
      const objectUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = attachment.fileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
      return { ok: true };
    } catch {
      return { ok: false, status: 0 };
    }
  },
};
