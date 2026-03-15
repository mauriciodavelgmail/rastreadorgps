/**
 * API Client - Comunicação com o backend
 */
const API = {
  baseUrl: window.location.origin + '/api',
  token: localStorage.getItem('token'),

  setToken(token) {
    this.token = token;
    if (token) {
      localStorage.setItem('token', token);
    } else {
      localStorage.removeItem('token');
    }
  },

  getHeaders() {
    const headers = { 'Content-Type': 'application/json' };
    if (this.token) headers['Authorization'] = `Bearer ${this.token}`;
    return headers;
  },

  async request(method, endpoint, body = null) {
    const opts = {
      method,
      headers: this.getHeaders()
    };
    if (body) opts.body = JSON.stringify(body);

    const res = await fetch(`${this.baseUrl}${endpoint}`, opts);
    const data = await res.json();

    if (!res.ok) {
      if (res.status === 401) {
        this.setToken(null);
        window.location.reload();
      }
      throw new Error(data.error || 'Erro na requisição');
    }
    return data;
  },

  get(endpoint) { return this.request('GET', endpoint); },
  post(endpoint, body) { return this.request('POST', endpoint, body); },
  put(endpoint, body) { return this.request('PUT', endpoint, body); },
  delete(endpoint) { return this.request('DELETE', endpoint); },

  // Auth
  login(email, password) { return this.post('/auth/login', { email, password }); },
  setupAdmin(name, email, password) { return this.post('/auth/setup', { name, email, password }); },
  checkSetup() { return this.get('/auth/check-setup'); },

  // Devices (client)
  getDevices() { return this.get('/devices'); },
  updateDevice(id, data) { return this.put(`/devices/${id}`, data); },
  sendCommand(deviceId, command_type) { return this.post(`/devices/${deviceId}/command`, { command_type }); },

  // Positions
  getPositions(deviceId, from, to, limit) {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (limit) params.set('limit', limit);
    return this.get(`/positions/${deviceId}?${params}`);
  },
  getLastPosition(deviceId) { return this.get(`/positions/${deviceId}/last`); },

  // Alerts
  getAlerts(opts = {}) {
    const params = new URLSearchParams();
    if (opts.unread) params.set('unread', 'true');
    if (opts.deviceId) params.set('deviceId', opts.deviceId);
    if (opts.limit) params.set('limit', opts.limit);
    return this.get(`/alerts?${params}`);
  },
  markAlertRead(id) { return this.put(`/alerts/${id}/read`); },
  markAllAlertsRead() { return this.put('/alerts/read-all'); },

  // Geofences
  getGeofences() { return this.get('/geofences'); },
  createGeofence(data) { return this.post('/geofences', data); },
  deleteGeofence(id) { return this.delete(`/geofences/${id}`); },

  // Reports
  getTripReport(deviceId, from, to) {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    return this.get(`/reports/trips/${deviceId}?${params}`);
  },
  getSummaryReport(deviceId, from, to) {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    return this.get(`/reports/summary/${deviceId}?${params}`);
  },

  // Admin
  adminGetUsers() { return this.get('/admin/users'); },
  adminCreateUser(data) { return this.post('/admin/users', data); },
  adminUpdateUser(id, data) { return this.put(`/admin/users/${id}`, data); },
  adminResetPassword(id, password) { return this.put(`/admin/users/${id}/password`, { password }); },
  adminDeleteUser(id) { return this.delete(`/admin/users/${id}`); },
  adminGetDevices() { return this.get('/admin/devices'); },
  adminCreateDevice(data) { return this.post('/admin/devices', data); },
  adminUpdateDevice(id, data) { return this.put(`/admin/devices/${id}`, data); },
  adminDeleteDevice(id) { return this.delete(`/admin/devices/${id}`); }
};
