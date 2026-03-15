/**
 * Módulo de Alertas
 */
const AlertsModule = {
  alerts: [],
  unreadCount: 0,

  async loadAlerts() {
    try {
      this.alerts = await API.getAlerts({ limit: 50 });
      this.unreadCount = this.alerts.filter(a => !a.is_read).length;
      this.updateBadge();
      this.renderAlertList();
    } catch (err) {
      console.error('Erro ao carregar alertas:', err);
    }
  },

  updateBadge() {
    const badge = document.getElementById('alert-badge');
    if (this.unreadCount > 0) {
      badge.textContent = this.unreadCount > 99 ? '99+' : this.unreadCount;
      badge.style.display = 'flex';
    } else {
      badge.style.display = 'none';
    }
  },

  renderAlertList() {
    const container = document.getElementById('alert-list');

    if (this.alerts.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <span class="material-icons-outlined">notifications_none</span>
          <p>Nenhum alerta</p>
        </div>`;
      return;
    }

    container.innerHTML = this.alerts.map(a => {
      const iconClass = this._getIconClass(a.type);
      const iconEmoji = this._getIconEmoji(a.type);
      const deviceName = a.device?.name || 'Dispositivo';
      const time = new Date(a.created_at).toLocaleString('pt-BR');

      return `
        <div class="alert-item ${a.is_read ? '' : 'unread'}" onclick="AlertsModule.handleAlertClick('${a.id}', ${a.latitude}, ${a.longitude})">
          <div class="alert-icon ${iconClass}">${iconEmoji}</div>
          <div class="alert-content">
            <strong>${this._escapeHtml(deviceName)}</strong>
            <p>${this._escapeHtml(a.message || a.type)}</p>
            <time>${time}</time>
          </div>
        </div>`;
    }).join('');
  },

  async handleAlertClick(alertId, lat, lng) {
    // Marcar como lido
    try {
      await API.markAlertRead(alertId);
      const alert = this.alerts.find(a => a.id === alertId);
      if (alert) alert.is_read = true;
      this.unreadCount = this.alerts.filter(a => !a.is_read).length;
      this.updateBadge();
      this.renderAlertList();
    } catch (err) {
      console.error(err);
    }

    // Centralizar no mapa
    if (lat && lng) {
      MapModule.map.setView([lat, lng], 16);
      L.popup()
        .setLatLng([lat, lng])
        .setContent('📍 Local do alerta')
        .openOn(MapModule.map);
    }
  },

  async markAllRead() {
    try {
      await API.markAllAlertsRead();
      this.alerts.forEach(a => a.is_read = true);
      this.unreadCount = 0;
      this.updateBadge();
      this.renderAlertList();
      App.toast('Todos os alertas marcados como lidos', 'success');
    } catch (err) {
      App.toast(err.message, 'error');
    }
  },

  handleNewAlert(data) {
    // Novo alerta via WebSocket
    this.alerts.unshift(data);
    this.unreadCount++;
    this.updateBadge();
    this.renderAlertList();
    App.toast(data.message || `Novo alerta: ${data.type}`, 'warning');
  },

  _getIconClass(type) {
    const classes = {
      sos: 'sos', overspeed: 'overspeed',
      geofence_enter: 'geofence', geofence_exit: 'geofence',
      low_battery: 'battery', power_cut: 'power'
    };
    return classes[type] || 'default';
  },

  _getIconEmoji(type) {
    const emojis = {
      sos: '🚨', overspeed: '⚡', geofence_enter: '📍',
      geofence_exit: '📍', low_battery: '🔋', power_cut: '🔌'
    };
    return emojis[type] || '⚠️';
  },

  _escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
};
