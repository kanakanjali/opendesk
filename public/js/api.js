// public/js/api.js  — HTTP client for OpenDesk backend
// Handles JWT storage and attaches Authorization header to protected requests.

const API = {
  base: '/api',
  _token: null,   // manager JWT — stored in memory only (never localStorage)

  /** Store the manager JWT received after a successful auth. */
  setToken(token) { this._token = token; },

  /** Clear the manager JWT (logout). */
  clearToken() { this._token = null; },

  /** True when a manager session is active. */
  hasToken() { return !!this._token; },

  async request(method, path, body, requiresAuth = false) {
    const headers = { 'Content-Type': 'application/json' };
    if (requiresAuth && this._token) {
      headers['Authorization'] = `Bearer ${this._token}`;
    }

    const opts = { method, headers };
    if (body) opts.body = JSON.stringify(body);

    const res  = await fetch(this.base + path, opts);
    const data = await res.json();

    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  },

  // ── Workspaces ────────────────────────────────────────────────────────
  createWorkspace: (name, passcode) =>
    API.request('POST', '/workspaces', { name, passcode }),

  getWorkspace: (code) =>
    API.request('GET', `/workspaces/${code}`),

  /** Authenticate and store the returned JWT. */
  async authWorkspace(code, passcode) {
    const data = await API.request('POST', `/workspaces/${code}/auth`, { passcode });
    if (data.token) API.setToken(data.token);
    return data;
  },

  // ── Feedback ──────────────────────────────────────────────────────────
  getFeedback: (code, params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return API.request('GET', `/workspaces/${code}/feedback${qs ? '?' + qs : ''}`);
  },

  submitFeedback: (code, text, category) =>
    API.request('POST', `/workspaces/${code}/feedback`, { text, category }),

  deleteByToken: (token) =>
    API.request('DELETE', `/feedback/token/${token}`),

  upvote: (code, id, delta) =>
    API.request('POST', `/workspaces/${code}/feedback/${id}/upvote`, { delta }),

  // ── Analytics (manager-protected) ────────────────────────────────────
  getAnalytics: (code) =>
    API.request('GET', `/workspaces/${code}/analytics`, null, true),

  // ── Action Items (manager-protected) ─────────────────────────────────
  getActions: (code) =>
    API.request('GET', `/workspaces/${code}/actions`, null, true),

  addAction: (code, text, urgency) =>
    API.request('POST', `/workspaces/${code}/actions`, { text, urgency }, true),

  toggleAction: (id) =>
    API.request('PATCH', `/actions/${id}`, null, true),

  deleteAction: (id) =>
    API.request('DELETE', `/actions/${id}`, null, true),
};
