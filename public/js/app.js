/**
 * App Principal - Inicialização e gerenciamento geral
 */
const App = {
  ws: null,
  user: null,

  init() {
    // Verificar autenticação
    const token = localStorage.getItem('token');
    if (token) {
      API.setToken(token);
      try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        if (payload.exp * 1000 < Date.now()) {
          this.logout();
          return;
        }
        this.user = payload;
        this.showApp();
      } catch {
        this.logout();
      }
    } else {
      this.showLogin();
    }
  },

  async showLogin() {
    document.getElementById('login-screen').style.display = 'flex';
    document.getElementById('app').style.display = 'none';

    // Verificar se admin já existe
    try {
      const { hasAdmin } = await API.checkSetup();
      if (!hasAdmin) {
        document.getElementById('login-form-container').style.display = 'none';
        document.getElementById('setup-form-container').style.display = 'block';
      } else {
        document.getElementById('login-form-container').style.display = 'block';
        document.getElementById('setup-form-container').style.display = 'none';
      }
    } catch {
      // Se falhar, mostra login normal
      document.getElementById('login-form-container').style.display = 'block';
      document.getElementById('setup-form-container').style.display = 'none';
    }

    this.setupLoginHandlers();
  },

  showApp() {
    document.getElementById('login-screen').style.display = 'none';
    document.getElementById('app').style.display = 'block';

    const isAdmin = this.user.role === 'admin';

    // Exibir nome e role
    document.getElementById('user-name').textContent = this.user.name || this.user.email;
    document.getElementById('user-role-badge').textContent = isAdmin ? 'Administrador' : 'Cliente';

    // Mostrar/esconder elementos admin
    document.querySelectorAll('.admin-only').forEach(el => {
      el.style.display = isAdmin ? '' : 'none';
    });

    // Iniciar mapa
    MapModule.init();

    // Iniciar módulos
    PlaybackModule.init();
    ReportsModule.init();
    GeofencesModule.init();

    if (isAdmin) {
      AdminModule.init();
      AdminModule.loadData();
    }

    // Carregar dados
    DevicesModule.loadDevices();
    AlertsModule.loadAlerts();
    GeofencesModule.loadGeofences();

    // Setup WebSocket
    this.connectWebSocket();

    // Setup UI handlers
    this.setupUIHandlers();

    // Refresh periódico
    setInterval(() => DevicesModule.loadDevices(), 30000);
    setInterval(() => AlertsModule.loadAlerts(), 60000);
  },

  setupLoginHandlers() {
    // Login
    document.getElementById('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errorEl = document.getElementById('login-error');
      errorEl.style.display = 'none';

      const email = document.getElementById('login-email').value.trim();
      const password = document.getElementById('login-password').value;

      try {
        const btn = document.getElementById('login-btn');
        btn.disabled = true;
        btn.textContent = 'Entrando...';

        const result = await API.login(email, password);
        API.setToken(result.token);
        this.user = result.user;
        this.showApp();
      } catch (err) {
        errorEl.textContent = err.message;
        errorEl.style.display = 'block';
      } finally {
        const btn = document.getElementById('login-btn');
        btn.disabled = false;
        btn.textContent = 'Entrar';
      }
    });

    // Setup admin (primeira vez)
    document.getElementById('setup-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errorEl = document.getElementById('login-error');
      errorEl.style.display = 'none';

      const name = document.getElementById('setup-name').value.trim();
      const email = document.getElementById('setup-email').value.trim();
      const password = document.getElementById('setup-password').value;

      try {
        const result = await API.setupAdmin(name, email, password);
        API.setToken(result.token);
        this.user = result.user;
        this.showApp();
      } catch (err) {
        errorEl.textContent = err.message;
        errorEl.style.display = 'block';
      }
    });

    // Toggle setup -> login
    const showLoginBtn = document.getElementById('show-login-from-setup');
    if (showLoginBtn) {
      showLoginBtn.addEventListener('click', (e) => {
        e.preventDefault();
        document.getElementById('setup-form-container').style.display = 'none';
        document.getElementById('login-form-container').style.display = 'block';
        document.getElementById('login-error').style.display = 'none';
      });
    }
  },

  setupUIHandlers() {
    // Sidebar toggle
    document.getElementById('sidebar-toggle').addEventListener('click', () => {
      const sidebar = document.getElementById('sidebar');
      sidebar.classList.toggle('hidden');
      MapModule.invalidateSize();
    });

    // Tabs
    document.querySelectorAll('.sidebar-tabs .tab').forEach(tab => {
      tab.addEventListener('click', () => {
        this.switchTab(tab.dataset.tab);
      });
    });

    // Alertas
    document.getElementById('alert-btn').addEventListener('click', () => {
      const panel = document.getElementById('alert-panel');
      panel.style.display = panel.style.display === 'none' ? 'flex' : 'none';
    });

    document.getElementById('btn-close-alerts').addEventListener('click', () => {
      document.getElementById('alert-panel').style.display = 'none';
    });

    document.getElementById('btn-read-all-alerts').addEventListener('click', () => {
      AlertsModule.markAllRead();
    });

    // Cercas virtuais — botões de desenho gerenciados por GeofencesModule.init()

    // User menu
    document.getElementById('user-menu-btn').addEventListener('click', () => {
      const dropdown = document.getElementById('user-dropdown');
      dropdown.style.display = dropdown.style.display === 'none' ? 'block' : 'none';
    });

    document.getElementById('btn-logout').addEventListener('click', (e) => {
      e.preventDefault();
      this.logout();
    });

    // Fechar dropdowns ao clicar fora
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.user-menu')) {
        document.getElementById('user-dropdown').style.display = 'none';
      }
    });

    // Modal
    document.getElementById('modal-close').addEventListener('click', () => this.closeModal());
    document.getElementById('modal-overlay').addEventListener('click', (e) => {
      if (e.target === e.currentTarget) this.closeModal();
    });
  },

  switchTab(tabName) {
    document.querySelectorAll('.sidebar-tabs .tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));

    const tab = document.querySelector(`.tab[data-tab="${tabName}"]`);
    const panel = document.getElementById(`panel-${tabName}`);
    if (tab) tab.classList.add('active');
    if (panel) panel.classList.add('active');

    // Limpar rotas ao mudar de aba (exceto playback)
    if (tabName !== 'playback') {
      PlaybackModule.stop();
    }
  },

  connectWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws?token=${API.token}`;

    this.ws = new WebSocket(wsUrl);

    this.ws.onopen = () => {
      console.log('[WS] Conectado');
      document.getElementById('refresh-text').textContent = 'Tempo real ativo';
    };

    this.ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        this.handleWSMessage(msg);
      } catch (err) {
        console.error('[WS] Erro ao processar mensagem:', err);
      }
    };

    this.ws.onclose = () => {
      console.log('[WS] Desconectado, reconectando...');
      document.getElementById('refresh-text').textContent = 'Reconectando...';
      setTimeout(() => this.connectWebSocket(), 5000);
    };

    this.ws.onerror = (err) => {
      console.error('[WS] Erro:', err);
    };
  },

  handleWSMessage(msg) {
    switch (msg.type) {
      case 'position':
        DevicesModule.handlePositionUpdate(msg.data);
        break;
      case 'status':
        DevicesModule.handleStatusUpdate(msg.data);
        break;
      case 'alert':
        AlertsModule.handleNewAlert(msg.data);
        break;
      case 'connected':
        console.log('[WS]', msg.message);
        break;
    }
  },

  // Modal helpers
  showModal(title, bodyHtml) {
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerHTML = bodyHtml;
    document.getElementById('modal-overlay').style.display = 'flex';
  },

  closeModal() {
    document.getElementById('modal-overlay').style.display = 'none';
    document.getElementById('modal-body').innerHTML = '';
  },

  // Toast notification
  toast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 4000);
  },

  logout() {
    API.setToken(null);
    this.user = null;
    if (this.ws) this.ws.close();
    window.location.reload();
  }
};

// Iniciar app quando DOM estiver pronto
document.addEventListener('DOMContentLoaded', () => App.init());
