// public/js/api.js  — thin HTTP client for OpenDesk backend

const API = {
  base: '/api',

  async request(method, path, body) {
    const opts = {
      method,
      headers: { 'Content-Type': 'application/json' },
    };
    if (body) opts.body = JSON.stringify(body);
    const res = await fetch(this.base + path, opts);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  },

  // Workspaces
  createWorkspace: (name, passcode) =>
    API.request('POST', '/workspaces', { name, passcode }),

  getWorkspace: (code) =>
    API.request('GET', `/workspaces/${code}`),

  authWorkspace: (code, passcode) =>
    API.request('POST', `/workspaces/${code}/auth`, { passcode }),

  // Feedback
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

  // Analytics
  getAnalytics: (code) =>
    API.request('GET', `/workspaces/${code}/analytics`),

  // Action items
  getActions: (code) =>
    API.request('GET', `/workspaces/${code}/actions`),

  addAction: (code, text, urgency) =>
    API.request('POST', `/workspaces/${code}/actions`, { text, urgency }),

  toggleAction: (id) =>
    API.request('PATCH', `/actions/${id}`),

  deleteAction: (id) =>
    API.request('DELETE', `/actions/${id}`),
};
