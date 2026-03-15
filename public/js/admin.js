/**
 * Módulo de Administração — Gerenciamento de clientes e veículos
 */
const AdminModule = {
  users: [],
  allDevices: [],

  init() {
    // Sub-tabs
    document.querySelectorAll('.admin-subtab').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.admin-subtab').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.admin-subpanel').forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        const panel = document.getElementById(btn.dataset.subtab);
        if (panel) panel.classList.add('active');
      });
    });

    document.getElementById('btn-admin-add-user').addEventListener('click', () => this.showAddUserForm());
    document.getElementById('btn-admin-add-device').addEventListener('click', () => this.showAddDeviceForm());
  },

  async loadData() {
    await Promise.all([this.loadUsers(), this.loadDevices()]);
  },

  // ==================== CLIENTES ====================

  async loadUsers() {
    try {
      this.users = await API.adminGetUsers();
      this.renderUserList();
    } catch (err) {
      console.error('Erro ao carregar clientes:', err);
    }
  },

  renderUserList() {
    const container = document.getElementById('admin-user-list');
    const clients = this.users.filter(u => u.role === 'client');
    document.getElementById('admin-user-count').textContent = `${clients.length} cliente(s)`;

    if (clients.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <span class="material-icons-outlined">people</span>
          <p>Nenhum cliente cadastrado</p>
        </div>`;
      return;
    }

    container.innerHTML = clients.map(u => {
      const deviceCount = this.allDevices.filter(d => d.user_id === u.id).length;
      return `
        <div class="admin-card ${u.is_active ? '' : 'inactive'}">
          <div class="admin-card-header">
            <div>
              <strong>${this._escapeHtml(u.name)}</strong>
              <div style="font-size:12px;color:var(--text-secondary)">${this._escapeHtml(u.email)}</div>
              ${u.phone ? `<div style="font-size:12px;color:var(--text-secondary)">${this._escapeHtml(u.phone)}</div>` : ''}
            </div>
            <div style="text-align:right">
              <span style="font-size:12px;color:var(--text-secondary)">${deviceCount} veículo(s)</span>
              ${!u.is_active ? '<div style="font-size:11px;color:var(--danger);font-weight:600">DESATIVADO</div>' : ''}
            </div>
          </div>
          <div class="admin-card-actions">
            <button class="btn btn-sm" onclick="AdminModule.showEditUserForm('${u.id}')" title="Editar">
              <span class="material-icons-outlined">edit</span>
            </button>
            <button class="btn btn-sm" onclick="AdminModule.showResetPasswordForm('${u.id}')" title="Redefinir senha">
              <span class="material-icons-outlined">key</span>
            </button>
            <button class="btn btn-sm ${u.is_active ? 'btn-warning' : 'btn-success'}" onclick="AdminModule.toggleUserActive('${u.id}', ${!u.is_active})" title="${u.is_active ? 'Desativar' : 'Ativar'}">
              <span class="material-icons-outlined">${u.is_active ? 'block' : 'check_circle'}</span>
            </button>
            <button class="btn btn-sm btn-danger" onclick="AdminModule.deleteUser('${u.id}', '${this._escapeHtml(u.name)}')" title="Remover">
              <span class="material-icons-outlined">delete</span>
            </button>
          </div>
        </div>`;
    }).join('');
  },

  showAddUserForm() {
    const html = `
      <form id="admin-user-form" onsubmit="AdminModule.saveUser(event)">
        <div class="form-group">
          <label>Nome *</label>
          <input type="text" id="au-name" required placeholder="Nome do cliente">
        </div>
        <div class="form-group">
          <label>Email *</label>
          <input type="email" id="au-email" required placeholder="cliente@email.com">
        </div>
        <div class="form-group">
          <label>Telefone</label>
          <input type="text" id="au-phone" placeholder="(27) 99999-0000">
        </div>
        <div class="form-group">
          <label>Senha *</label>
          <input type="password" id="au-password" required minlength="6" placeholder="Mínimo 6 caracteres">
        </div>
        <button type="submit" class="btn btn-primary btn-block">Criar Cliente</button>
      </form>`;
    App.showModal('Novo Cliente', html);
  },

  async saveUser(e) {
    e.preventDefault();
    try {
      await API.adminCreateUser({
        name: document.getElementById('au-name').value.trim(),
        email: document.getElementById('au-email').value.trim(),
        phone: document.getElementById('au-phone').value.trim() || null,
        password: document.getElementById('au-password').value
      });
      App.closeModal();
      App.toast('Cliente criado com sucesso!', 'success');
      await this.loadUsers();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  },

  showEditUserForm(userId) {
    const u = this.users.find(x => x.id === userId);
    if (!u) return;

    const html = `
      <form onsubmit="AdminModule.updateUser(event, '${u.id}')">
        <div class="form-group">
          <label>Nome *</label>
          <input type="text" id="au-name" required value="${this._escapeHtml(u.name)}">
        </div>
        <div class="form-group">
          <label>Email</label>
          <input type="email" value="${this._escapeHtml(u.email)}" disabled>
        </div>
        <div class="form-group">
          <label>Telefone</label>
          <input type="text" id="au-phone" value="${this._escapeHtml(u.phone || '')}">
        </div>
        <button type="submit" class="btn btn-primary btn-block">Salvar</button>
      </form>`;
    App.showModal('Editar Cliente', html);
  },

  async updateUser(e, id) {
    e.preventDefault();
    try {
      await API.adminUpdateUser(id, {
        name: document.getElementById('au-name').value.trim(),
        phone: document.getElementById('au-phone').value.trim() || null
      });
      App.closeModal();
      App.toast('Cliente atualizado!', 'success');
      await this.loadUsers();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  },

  showResetPasswordForm(userId) {
    const u = this.users.find(x => x.id === userId);
    if (!u) return;

    const html = `
      <form onsubmit="AdminModule.resetPassword(event, '${u.id}')">
        <p style="margin-bottom:12px;font-size:13px">Redefinir senha de <strong>${this._escapeHtml(u.name)}</strong></p>
        <div class="form-group">
          <label>Nova Senha *</label>
          <input type="password" id="au-new-password" required minlength="6" placeholder="Mínimo 6 caracteres">
        </div>
        <button type="submit" class="btn btn-primary btn-block">Redefinir Senha</button>
      </form>`;
    App.showModal('Redefinir Senha', html);
  },

  async resetPassword(e, id) {
    e.preventDefault();
    try {
      await API.adminResetPassword(id, document.getElementById('au-new-password').value);
      App.closeModal();
      App.toast('Senha redefinida!', 'success');
    } catch (err) {
      App.toast(err.message, 'error');
    }
  },

  async toggleUserActive(id, activate) {
    try {
      await API.adminUpdateUser(id, { is_active: activate });
      App.toast(activate ? 'Cliente ativado' : 'Cliente desativado', 'success');
      await this.loadUsers();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  },

  async deleteUser(id, name) {
    if (!confirm(`Remover cliente "${name}"?\nTodos os veículos e dados serão perdidos.`)) return;
    try {
      await API.adminDeleteUser(id);
      App.toast('Cliente removido', 'success');
      await this.loadData();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  },

  // ==================== VEÍCULOS (ADMIN) ====================

  async loadDevices() {
    try {
      this.allDevices = await API.adminGetDevices();
      this.renderDeviceList();
    } catch (err) {
      console.error('Erro ao carregar veículos (admin):', err);
    }
  },

  renderDeviceList() {
    const container = document.getElementById('admin-device-list');
    document.getElementById('admin-device-count').textContent = `${this.allDevices.length} veículo(s)`;

    if (this.allDevices.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <span class="material-icons-outlined">directions_car</span>
          <p>Nenhum veículo cadastrado</p>
        </div>`;
      return;
    }

    container.innerHTML = this.allDevices.map(d => {
      const ownerName = d.user?.name || 'Sem dono';
      const s = d.device_status || {};
      const statusDot = s.is_online ? 'online' : 'offline';

      return `
        <div class="admin-card">
          <div class="admin-card-header">
            <div>
              <strong>${this._escapeHtml(d.name)}</strong>
              ${d.plate ? `<span style="font-size:12px;margin-left:6px;color:var(--text-secondary)">${this._escapeHtml(d.plate)}</span>` : ''}
              <div style="font-size:12px;color:var(--text-secondary)">IMEI: ${this._escapeHtml(d.imei)}</div>
              <div style="font-size:12px;color:var(--text-secondary)">Cliente: ${this._escapeHtml(ownerName)}</div>
            </div>
            <div style="text-align:right">
              <div class="status-dot ${statusDot}" style="display:inline-block;margin-bottom:4px"></div>
              ${d.is_blocked ? '<div style="font-size:11px;color:var(--danger);font-weight:600">BLOQUEADO</div>' : ''}
            </div>
          </div>
          <div class="admin-card-actions">
            <button class="btn btn-sm" onclick="AdminModule.showEditDeviceForm('${d.id}')" title="Editar">
              <span class="material-icons-outlined">edit</span>
            </button>
            <button class="btn btn-sm btn-danger" onclick="AdminModule.deleteDevice('${d.id}', '${this._escapeHtml(d.name)}')" title="Remover">
              <span class="material-icons-outlined">delete</span>
            </button>
          </div>
        </div>`;
    }).join('');
  },

  showAddDeviceForm() {
    const clients = this.users.filter(u => u.role === 'client' && u.is_active);
    const clientOptions = clients.map(u =>
      `<option value="${u.id}">${this._escapeHtml(u.name)} (${this._escapeHtml(u.email)})</option>`
    ).join('');

    if (clients.length === 0) {
      App.showModal('Novo Veículo', '<p>Cadastre pelo menos um cliente antes de adicionar veículos.</p>');
      return;
    }

    const html = `
      <form id="admin-device-form" onsubmit="AdminModule.saveDevice(event)">
        <div class="form-group">
          <label>Cliente *</label>
          <select id="ad-user" class="form-control" required>${clientOptions}</select>
        </div>
        <div class="form-group">
          <label>IMEI *</label>
          <input type="text" id="ad-imei" required placeholder="869731054209739" maxlength="15" pattern="[0-9]{15}">
        </div>
        <div class="form-group">
          <label>Nome *</label>
          <input type="text" id="ad-name" required placeholder="Ex: Gol Prata">
        </div>
        <div class="form-group">
          <label>Placa</label>
          <input type="text" id="ad-plate" placeholder="ABC1D23">
        </div>
        <div class="form-group">
          <label>Nº SIM Card</label>
          <input type="text" id="ad-sim" placeholder="27997907755">
        </div>
        <div class="form-group">
          <label>Categoria</label>
          <select id="ad-category" class="form-control">
            <option value="car">Carro</option>
            <option value="truck">Caminhão</option>
            <option value="motorcycle">Moto</option>
            <option value="bus">Ônibus</option>
            <option value="van">Van</option>
            <option value="other">Outro</option>
          </select>
        </div>
        <div class="form-group">
          <label>Limite de Velocidade (km/h)</label>
          <input type="number" id="ad-overspeed" value="0" min="0" max="300">
        </div>
        <button type="submit" class="btn btn-primary btn-block">Cadastrar Veículo</button>
      </form>`;
    App.showModal('Novo Veículo', html);
  },

  async saveDevice(e) {
    e.preventDefault();
    try {
      await API.adminCreateDevice({
        user_id: document.getElementById('ad-user').value,
        imei: document.getElementById('ad-imei').value.trim(),
        name: document.getElementById('ad-name').value.trim(),
        plate: document.getElementById('ad-plate').value.trim() || null,
        sim_number: document.getElementById('ad-sim').value.trim() || null,
        category: document.getElementById('ad-category').value,
        icon: document.getElementById('ad-category').value,
        overspeed_limit: parseInt(document.getElementById('ad-overspeed').value) || 0
      });
      App.closeModal();
      App.toast('Veículo cadastrado!', 'success');
      await this.loadDevices();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  },

  showEditDeviceForm(deviceId) {
    const d = this.allDevices.find(x => x.id === deviceId);
    if (!d) return;

    const clients = this.users.filter(u => u.role === 'client');
    const clientOptions = clients.map(u =>
      `<option value="${u.id}" ${u.id === d.user_id ? 'selected' : ''}>${this._escapeHtml(u.name)}</option>`
    ).join('');

    const html = `
      <form onsubmit="AdminModule.updateDevice(event, '${d.id}')">
        <div class="form-group">
          <label>Cliente</label>
          <select id="ad-user" class="form-control">${clientOptions}</select>
        </div>
        <div class="form-group">
          <label>IMEI</label>
          <input type="text" value="${this._escapeHtml(d.imei)}" disabled>
        </div>
        <div class="form-group">
          <label>Nome *</label>
          <input type="text" id="ad-name" required value="${this._escapeHtml(d.name)}">
        </div>
        <div class="form-group">
          <label>Placa</label>
          <input type="text" id="ad-plate" value="${this._escapeHtml(d.plate || '')}">
        </div>
        <div class="form-group">
          <label>Nº SIM Card</label>
          <input type="text" id="ad-sim" value="${this._escapeHtml(d.sim_number || '')}">
        </div>
        <div class="form-group">
          <label>Categoria</label>
          <select id="ad-category" class="form-control">
            <option value="car" ${d.category === 'car' ? 'selected' : ''}>Carro</option>
            <option value="truck" ${d.category === 'truck' ? 'selected' : ''}>Caminhão</option>
            <option value="motorcycle" ${d.category === 'motorcycle' ? 'selected' : ''}>Moto</option>
            <option value="bus" ${d.category === 'bus' ? 'selected' : ''}>Ônibus</option>
            <option value="van" ${d.category === 'van' ? 'selected' : ''}>Van</option>
            <option value="other" ${d.category === 'other' ? 'selected' : ''}>Outro</option>
          </select>
        </div>
        <div class="form-group">
          <label>Limite de Velocidade (km/h)</label>
          <input type="number" id="ad-overspeed" value="${d.overspeed_limit || 0}" min="0" max="300">
        </div>
        <button type="submit" class="btn btn-primary btn-block">Salvar</button>
      </form>`;
    App.showModal('Editar Veículo', html);
  },

  async updateDevice(e, id) {
    e.preventDefault();
    try {
      await API.adminUpdateDevice(id, {
        user_id: document.getElementById('ad-user').value,
        name: document.getElementById('ad-name').value.trim(),
        plate: document.getElementById('ad-plate').value.trim() || null,
        sim_number: document.getElementById('ad-sim').value.trim() || null,
        category: document.getElementById('ad-category').value,
        icon: document.getElementById('ad-category').value,
        overspeed_limit: parseInt(document.getElementById('ad-overspeed').value) || 0
      });
      App.closeModal();
      App.toast('Veículo atualizado!', 'success');
      await this.loadDevices();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  },

  async deleteDevice(id, name) {
    if (!confirm(`Remover veículo "${name}"?\nTodos os dados de rastreamento serão perdidos.`)) return;
    try {
      await API.adminDeleteDevice(id);
      App.toast('Veículo removido', 'success');
      await this.loadDevices();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  },

  _escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
};
