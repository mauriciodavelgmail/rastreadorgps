/**
 * Módulo de Dispositivos (visão do cliente)
 */
const DevicesModule = {
  devices: [],

  async loadDevices() {
    try {
      this.devices = await API.getDevices();
      this.renderDeviceList();
      this.renderManagerList();
      this.updateCounters();
      this.updateSelectOptions();

      // Atualizar marcadores no mapa
      this.devices.forEach(d => MapModule.updateDeviceMarker(d));

      if (this.devices.length > 0) {
        MapModule.fitAllDevices();
      }
    } catch (err) {
      console.error('Erro ao carregar dispositivos:', err);
    }
  },

  renderDeviceList() {
    const container = document.getElementById('device-list');
    if (this.devices.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <span class="material-icons-outlined">directions_car</span>
          <p>Nenhum veículo cadastrado</p>
          <p style="font-size:12px;margin-top:8px;color:var(--text-secondary)">Contate o administrador para vincular veículos à sua conta</p>
        </div>`;
      return;
    }

    container.innerHTML = this.devices.map(d => {
      const s = d.device_status || {};
      const isOnline = s.is_online;
      const speed = s.speed || 0;
      const lastUpdate = s.last_update ? this._timeAgo(new Date(s.last_update)) : 'Sem dados';
      const battery = s.battery_level != null ? `${s.battery_level}%` : '---';
      const isBlocked = d.is_blocked;

      return `
        <div class="device-card" data-device-id="${d.id}" onclick="DevicesModule.selectDevice('${d.id}')">
          <div class="device-card-header">
            <div class="device-card-name">
              <span class="material-icons-outlined">directions_car</span>
              <strong>${this._escapeHtml(d.name)}</strong>
              ${d.plate ? `<small>${this._escapeHtml(d.plate)}</small>` : ''}
            </div>
            <div style="display:flex;align-items:center;gap:6px">
              ${isBlocked ? '<span class="material-icons-outlined" style="color:var(--danger);font-size:16px" title="Bloqueado">lock</span>' : ''}
              <div class="status-dot ${isOnline ? 'online' : 'offline'}"></div>
            </div>
          </div>
          <div class="device-card-info">
            <span>
              <span class="material-icons-outlined">speed</span>
              ${speed} km/h
            </span>
            <span>
              <span class="material-icons-outlined">battery_std</span>
              ${battery}
            </span>
            <span>
              <span class="material-icons-outlined">schedule</span>
              ${lastUpdate}
            </span>
          </div>
          <div class="device-card-actions">
            <button class="btn btn-sm" onclick="event.stopPropagation(); DevicesModule.followDevice('${d.id}')" title="Seguir">
              <span class="material-icons-outlined">my_location</span>
            </button>
            <button class="btn btn-sm" onclick="event.stopPropagation(); PlaybackModule.quickPlayback('${d.id}')" title="Histórico de hoje">
              <span class="material-icons-outlined">route</span>
            </button>
            <button class="btn btn-sm ${isBlocked ? 'btn-success' : 'btn-danger'}" onclick="event.stopPropagation(); DevicesModule.toggleBlock('${d.id}', ${isBlocked})" title="${isBlocked ? 'Desbloquear' : 'Bloquear'}">
              <span class="material-icons-outlined">${isBlocked ? 'lock_open' : 'lock'}</span>
            </button>
          </div>
        </div>`;
    }).join('');
  },

  renderManagerList() {
    const container = document.getElementById('device-manager-list');
    if (this.devices.length === 0) {
      container.innerHTML = '<div class="empty-state"><p>Nenhum veículo</p></div>';
      return;
    }

    const categoryLabels = {
      car: '🚗 Carro', truck: '🚛 Caminhão', motorcycle: '🏍️ Moto',
      bus: '🚌 Ônibus', van: '🚐 Van', other: '📦 Outro'
    };

    container.innerHTML = this.devices.map(d => `
      <div class="device-card" style="cursor:default">
        <div class="device-card-header">
          <div class="device-card-name">
            <span class="material-icons-outlined">directions_car</span>
            <strong>${this._escapeHtml(d.name)}</strong>
          </div>
        </div>
        <div class="device-card-info" style="margin-top:4px">
          <span>Placa: ${this._escapeHtml(d.plate || '---')}</span>
          <span>${categoryLabels[d.category] || d.category}</span>
        </div>
        <div class="device-card-actions">
          <button class="btn btn-sm" onclick="DevicesModule.showEditForm('${d.id}')">
            <span class="material-icons-outlined">edit</span> Editar
          </button>
        </div>
      </div>
    `).join('');
  },

  updateCounters() {
    const online = this.devices.filter(d => d.device_status?.is_online).length;
    const offline = this.devices.length - online;
    document.getElementById('count-online').textContent = online;
    document.getElementById('count-offline').textContent = offline;
  },

  updateSelectOptions() {
    const selects = ['playback-device', 'report-device'];
    selects.forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      el.innerHTML = this.devices.map(d =>
        `<option value="${d.id}">${this._escapeHtml(d.name)} ${d.plate ? `(${this._escapeHtml(d.plate)})` : ''}</option>`
      ).join('');
    });
  },

  selectDevice(deviceId) {
    document.querySelectorAll('.device-card').forEach(c => c.classList.remove('active'));
    const card = document.querySelector(`[data-device-id="${deviceId}"]`);
    if (card) card.classList.add('active');
    MapModule.focusDevice(deviceId);
  },

  followDevice(deviceId) {
    MapModule.focusDevice(deviceId);
  },

  showEditForm(deviceId) {
    const d = this.devices.find(x => x.id === deviceId);
    if (!d) return;

    const categoryLabels = {
      car: 'Carro', truck: 'Caminhão', motorcycle: 'Moto',
      bus: 'Ônibus', van: 'Van', other: 'Outro'
    };

    const html = `
      <form id="device-form" onsubmit="DevicesModule.updateDevice(event, '${d.id}')">
        <div class="form-group">
          <label>Nome do Veículo *</label>
          <input type="text" id="device-name" required value="${this._escapeHtml(d.name)}">
        </div>
        <div class="form-group">
          <label>Categoria</label>
          <select id="device-category" class="form-control">
            ${Object.entries(categoryLabels).map(([val, label]) =>
              `<option value="${val}" ${d.category === val ? 'selected' : ''}>${label}</option>`
            ).join('')}
          </select>
        </div>
        <p style="font-size:12px;color:var(--text-secondary);margin-bottom:12px">
          Placa: ${this._escapeHtml(d.plate || '---')} · IMEI: ${this._escapeHtml(d.imei)}
        </p>
        <button type="submit" class="btn btn-primary btn-block">Salvar</button>
      </form>`;
    App.showModal('Editar Veículo', html);
  },

  async updateDevice(e, id) {
    e.preventDefault();
    try {
      await API.updateDevice(id, {
        name: document.getElementById('device-name').value.trim(),
        category: document.getElementById('device-category').value
      });
      App.closeModal();
      App.toast('Veículo atualizado!', 'success');
      await this.loadDevices();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  },

  async toggleBlock(deviceId, currentlyBlocked) {
    const d = this.devices.find(x => x.id === deviceId);
    if (!d) return;

    const action = currentlyBlocked ? 'desbloquear' : 'bloquear';
    if (!confirm(`Tem certeza que deseja ${action} "${d.name}"?`)) return;

    try {
      const result = await API.sendCommand(deviceId, currentlyBlocked ? 'unblock' : 'block');
      App.toast(result.message, result.sent_via === 'tcp' ? 'success' : 'warning');

      // Se não enviou via TCP, mostrar instrução de SMS
      if (result.sent_via === 'pending') {
        const smsInfo = `
          <div style="text-align:center">
            <p style="margin-bottom:12px">O veículo está <strong>offline</strong>. Envie o comando via SMS:</p>
            <div style="background:var(--bg-secondary);padding:16px;border-radius:var(--radius);margin:12px 0;font-family:monospace;font-size:18px;font-weight:bold;letter-spacing:1px">
              ${this._escapeHtml(result.sms_command)}
            </div>
            ${result.sim_number ? `<p style="font-size:13px;color:var(--text-secondary)">Enviar para: <strong>${this._escapeHtml(result.sim_number)}</strong></p>` : ''}
            <p style="font-size:12px;color:var(--text-secondary);margin-top:12px">O comando será executado quando o rastreador receber o SMS</p>
          </div>`;
        App.showModal(currentlyBlocked ? 'Desbloquear Veículo' : 'Bloquear Veículo', smsInfo);
      }

      await this.loadDevices();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  },

  /**
   * Atualiza um dispositivo específico com dados do WebSocket
   */
  handlePositionUpdate(data) {
    const device = this.devices.find(d => d.id === data.deviceId);
    if (!device) return;

    // Atualizar dados locais
    if (!device.device_status) device.device_status = {};
    Object.assign(device.device_status, {
      latitude: data.latitude,
      longitude: data.longitude,
      speed: data.speed,
      course: data.course,
      is_online: true,
      last_update: new Date().toISOString(),
      battery_level: data.battery_level,
      ignition: data.ignition
    });

    // Atualizar UI
    MapModule.updateDeviceMarker(device);
    this.renderDeviceList();
    this.updateCounters();
  },

  handleStatusUpdate(data) {
    const device = this.devices.find(d => d.id === data.deviceId);
    if (!device) return;

    if (!device.device_status) device.device_status = {};
    device.device_status.is_online = data.isOnline;

    MapModule.updateDeviceMarker(device);
    this.renderDeviceList();
    this.updateCounters();
  },

  _timeAgo(date) {
    const seconds = Math.floor((new Date() - date) / 1000);
    if (seconds < 60) return 'Agora';
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}min`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h`;
    const days = Math.floor(hours / 24);
    return `${days}d`;
  },

  _escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
};
