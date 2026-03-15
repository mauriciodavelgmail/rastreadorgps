/**
 * Módulo de Cercas Virtuais (Geofences) - Com desenho no mapa
 */
const GeofencesModule = {
  geofences: [],
  pendingShape: null, // { type, layer, data }

  init() {
    document.getElementById('btn-draw-polygon').addEventListener('click', () => this.startDraw('polygon'));
    document.getElementById('btn-draw-rectangle').addEventListener('click', () => this.startDraw('rectangle'));
    document.getElementById('btn-draw-circle').addEventListener('click', () => this.startDraw('circle'));
    document.getElementById('btn-add-geofence').addEventListener('click', () => this.showManualForm());
    document.getElementById('btn-cancel-draw').addEventListener('click', () => this.cancelDraw());
  },

  async loadGeofences() {
    try {
      this.geofences = await API.getGeofences();
      this.renderList();
      this.geofences.forEach(g => MapModule.addGeofence(g));
    } catch (err) {
      console.error('Erro ao carregar cercas:', err);
    }
  },

  /**
   * Inicia o modo de desenho no mapa
   */
  startDraw(shapeType) {
    const hints = {
      polygon: 'Clique no mapa para criar os pontos do polígono. Clique no primeiro ponto para fechar.',
      rectangle: 'Clique e arraste para desenhar o retângulo no mapa.',
      circle: 'Clique no centro e arraste para definir o raio do círculo.'
    };

    document.getElementById('geofence-hint-text').textContent = hints[shapeType];
    document.getElementById('geofence-draw-hint').style.display = 'flex';

    MapModule.startDrawing(shapeType, (type, layer) => {
      this._onShapeDrawn(type, layer);
    });
  },

  cancelDraw() {
    MapModule.cancelDrawing();
    document.getElementById('geofence-draw-hint').style.display = 'none';
    this.pendingShape = null;
  },

  /**
   * Callback quando o usuário finaliza o desenho no mapa
   */
  _onShapeDrawn(type, layer) {
    document.getElementById('geofence-draw-hint').style.display = 'none';

    let shapeData;

    if (type === 'circle') {
      const center = layer.getLatLng();
      const radius = Math.round(layer.getRadius());
      shapeData = {
        type: 'circle',
        center_lat: center.lat,
        center_lng: center.lng,
        radius
      };
    } else {
      // polygon ou rectangle → extrair pontos
      const latlngs = layer.getLatLngs()[0];
      const points = latlngs.map(ll => ({ lat: ll.lat, lng: ll.lng }));
      shapeData = {
        type: 'polygon',
        polygon_points: points
      };
    }

    this.pendingShape = { type, layer, data: shapeData };
    this._showSaveForm(shapeData);
  },

  /**
   * Modal para nomear e configurar a cerca após desenhar
   */
  _showSaveForm(shapeData) {
    const shapeInfo = shapeData.type === 'circle'
      ? `Círculo — Raio: ${shapeData.radius}m`
      : `Polígono — ${shapeData.polygon_points.length} vértices`;

    const deviceOptions = DevicesModule.devices.map(d =>
      `<label style="display:flex;align-items:center;gap:6px;margin-bottom:4px">
        <input type="checkbox" value="${d.id}" class="geofence-device-check" checked>
        ${this._escapeHtml(d.name)}
      </label>`
    ).join('');

    const html = `
      <div style="background:var(--primary-light);padding:10px 12px;border-radius:var(--radius);margin-bottom:16px;font-size:13px">
        <strong>📐 ${shapeInfo}</strong>
      </div>
      <form id="geofence-save-form" onsubmit="GeofencesModule.saveDrawnGeofence(event)">
        <div class="form-group">
          <label>Nome da cerca *</label>
          <input type="text" id="gf-name" required placeholder="Ex: Garagem, Trabalho, Escola" autofocus>
        </div>
        <div class="form-group">
          <label>Veículos monitorados</label>
          ${deviceOptions || '<p style="font-size:12px;color:var(--text-secondary)">Nenhum veículo cadastrado</p>'}
        </div>
        <div class="form-group">
          <label style="display:flex;align-items:center;gap:6px">
            <input type="checkbox" id="gf-alert-enter" checked> Alertar ao entrar
          </label>
          <label style="display:flex;align-items:center;gap:6px;margin-top:4px">
            <input type="checkbox" id="gf-alert-exit" checked> Alertar ao sair
          </label>
        </div>
        <button type="submit" class="btn btn-primary btn-block">
          <span class="material-icons-outlined">check</span> Salvar Cerca Virtual
        </button>
      </form>`;

    App.showModal('Salvar Cerca Virtual', html);
  },

  async saveDrawnGeofence(e) {
    e.preventDefault();

    if (!this.pendingShape) {
      App.toast('Nenhuma forma desenhada', 'error');
      return;
    }

    const alertOnEnter = document.getElementById('gf-alert-enter').checked;
    const alertOnExit = document.getElementById('gf-alert-exit').checked;
    const checkedDevices = document.querySelectorAll('.geofence-device-check:checked');
    const devices = Array.from(checkedDevices).map(cb => ({
      device_id: cb.value,
      alert_on_enter: alertOnEnter,
      alert_on_exit: alertOnExit
    }));

    const payload = {
      name: document.getElementById('gf-name').value.trim(),
      ...this.pendingShape.data,
      devices
    };

    try {
      await API.createGeofence(payload);
      App.closeModal();
      MapModule.cancelDrawing();
      this.pendingShape = null;
      App.toast('Cerca virtual criada com sucesso!', 'success');
      await this.loadGeofences();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  },

  /**
   * Formulário manual (por coordenadas)
   */
  showManualForm() {
    const deviceOptions = DevicesModule.devices.map(d =>
      `<label style="display:flex;align-items:center;gap:6px;margin-bottom:4px">
        <input type="checkbox" value="${d.id}" class="geofence-device-check">
        ${this._escapeHtml(d.name)}
      </label>`
    ).join('');

    const html = `
      <form id="geofence-form" onsubmit="GeofencesModule.saveManualGeofence(event)">
        <div class="form-group">
          <label>Nome *</label>
          <input type="text" id="gf-name" required placeholder="Ex: Garagem, Trabalho">
        </div>
        <div class="form-group">
          <label>Tipo</label>
          <select id="gf-type" class="form-control">
            <option value="circle">Círculo</option>
          </select>
        </div>
        <div class="form-group">
          <label>Latitude do Centro *</label>
          <input type="number" id="gf-lat" step="any" required placeholder="-20.3155">
        </div>
        <div class="form-group">
          <label>Longitude do Centro *</label>
          <input type="number" id="gf-lng" step="any" required placeholder="-40.3128">
        </div>
        <div class="form-group">
          <label>Raio (metros) *</label>
          <input type="number" id="gf-radius" required value="500" min="50" max="50000">
        </div>
        <div class="form-group">
          <label>Veículos monitorados</label>
          ${deviceOptions || '<p style="font-size:12px;color:var(--text-secondary)">Nenhum veículo cadastrado</p>'}
        </div>
        <p style="font-size:12px;color:var(--text-secondary);margin-bottom:12px">
          💡 Dica: Clique no mapa para preencher latitude/longitude
        </p>
        <button type="submit" class="btn btn-primary btn-block">Criar Cerca Virtual</button>
      </form>`;

    App.showModal('Nova Cerca Virtual (Manual)', html);

    const clickHandler = (e) => {
      const latInput = document.getElementById('gf-lat');
      const lngInput = document.getElementById('gf-lng');
      if (latInput && lngInput) {
        latInput.value = e.latlng.lat.toFixed(6);
        lngInput.value = e.latlng.lng.toFixed(6);
      }
    };
    MapModule.map.on('click', clickHandler);

    const observer = new MutationObserver(() => {
      if (document.getElementById('modal-overlay').style.display === 'none') {
        MapModule.map.off('click', clickHandler);
        observer.disconnect();
      }
    });
    observer.observe(document.getElementById('modal-overlay'), { attributes: true });
  },

  async saveManualGeofence(e) {
    e.preventDefault();

    const checkedDevices = document.querySelectorAll('.geofence-device-check:checked');
    const devices = Array.from(checkedDevices).map(cb => ({
      device_id: cb.value,
      alert_on_enter: true,
      alert_on_exit: true
    }));

    try {
      await API.createGeofence({
        name: document.getElementById('gf-name').value.trim(),
        type: document.getElementById('gf-type').value,
        center_lat: parseFloat(document.getElementById('gf-lat').value),
        center_lng: parseFloat(document.getElementById('gf-lng').value),
        radius: parseFloat(document.getElementById('gf-radius').value),
        devices
      });

      App.closeModal();
      App.toast('Cerca virtual criada!', 'success');
      await this.loadGeofences();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  },

  renderList() {
    const container = document.getElementById('geofence-list');

    if (this.geofences.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <span class="material-icons-outlined">fence</span>
          <p>Nenhuma cerca virtual criada</p>
          <p style="font-size:12px;margin-top:8px;color:var(--text-secondary)">Use os botões acima para desenhar cercas diretamente no mapa</p>
        </div>`;
      return;
    }

    container.innerHTML = this.geofences.map(g => {
      const typeLabel = g.type === 'circle'
        ? `Círculo · Raio: ${g.radius}m`
        : `Polígono · ${(g.polygon_points || []).length} vértices`;

      return `
        <div class="geofence-item">
          <div class="geofence-item-header">
            <strong>${this._escapeHtml(g.name)}</strong>
            <div>
              <button class="btn btn-sm" onclick="GeofencesModule.focusGeofence('${g.id}')" title="Ver no mapa">
                <span class="material-icons-outlined">visibility</span>
              </button>
              <button class="btn btn-sm btn-danger" onclick="GeofencesModule.deleteGeofence('${g.id}')">
                <span class="material-icons-outlined">delete</span>
              </button>
            </div>
          </div>
          <div style="font-size:12px;color:var(--text-secondary);margin-top:4px">
            ${typeLabel}
            · ${(g.device_geofences || []).length} veículo(s)
          </div>
        </div>
      `;
    }).join('');
  },

  focusGeofence(id) {
    const layer = MapModule.geofenceLayers[id];
    if (layer) {
      MapModule.map.fitBounds(layer.getBounds().pad(0.2));
    }
  },

  async deleteGeofence(id) {
    if (!confirm('Tem certeza que deseja remover esta cerca virtual?')) return;

    try {
      await API.deleteGeofence(id);
      MapModule.removeGeofence(id);
      App.toast('Cerca virtual removida', 'success');
      await this.loadGeofences();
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
