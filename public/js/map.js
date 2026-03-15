/**
 * Módulo de Mapa - Gerencia o Leaflet map
 */
const MapModule = {
  map: null,
  markers: {},       // deviceId -> marker
  polylines: {},     // deviceId -> polyline
  geofenceLayers: {},
  selectedDeviceId: null,
  drawControl: null,
  drawnItems: null,
  activeDrawHandler: null,

  init() {
    this.map = L.map('map', {
      zoomControl: true,
      attributionControl: true
    }).setView([-20.3155, -40.3128], 13);

    // Camadas de mapa
    const streets = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap contributors',
      maxZoom: 19
    });

    const satellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      attribution: '© Esri',
      maxZoom: 19
    });

    const topo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenTopoMap',
      maxZoom: 17
    });

    streets.addTo(this.map);

    L.control.layers({
      'Mapa': streets,
      'Satélite': satellite,
      'Topográfico': topo
    }).addTo(this.map);

    // Layer para formas desenhadas
    this.drawnItems = new L.FeatureGroup();
    this.map.addLayer(this.drawnItems);

    // Listener para quando uma forma é desenhada
    this.map.on(L.Draw.Event.CREATED, (e) => {
      const layer = e.layer;
      const type = e.layerType;
      this.drawnItems.addLayer(layer);

      if (this._onDrawComplete) {
        this._onDrawComplete(type, layer);
      }
    });

    // Invalidar tamanho quando sidebar abre/fecha
    setTimeout(() => this.map.invalidateSize(), 300);
  },

  /**
   * Inicia modo de desenho no mapa
   * @param {'polygon'|'rectangle'|'circle'} shapeType
   * @param {Function} onComplete - callback(type, layer)
   */
  startDrawing(shapeType, onComplete) {
    this.cancelDrawing();
    this._onDrawComplete = onComplete;

    const options = {
      shapeOptions: {
        color: '#1a73e8',
        fillColor: '#1a73e8',
        fillOpacity: 0.15,
        weight: 3
      }
    };

    switch (shapeType) {
      case 'polygon':
        this.activeDrawHandler = new L.Draw.Polygon(this.map, options);
        break;
      case 'rectangle':
        this.activeDrawHandler = new L.Draw.Rectangle(this.map, options);
        break;
      case 'circle':
        this.activeDrawHandler = new L.Draw.Circle(this.map, options);
        break;
    }

    if (this.activeDrawHandler) {
      this.activeDrawHandler.enable();
    }
  },

  cancelDrawing() {
    if (this.activeDrawHandler) {
      this.activeDrawHandler.disable();
      this.activeDrawHandler = null;
    }
    this._onDrawComplete = null;
    // Limpar formas temporárias
    this.drawnItems.clearLayers();
  },

  /**
   * Cria ou atualiza marcador de um dispositivo
   */
  updateDeviceMarker(device) {
    const status = device.device_status;
    if (!status || !status.latitude || !status.longitude) return;

    const lat = status.latitude;
    const lng = status.longitude;
    const isOnline = status.is_online;

    // Ícone personalizado
    const icon = this._createDeviceIcon(device.icon || 'car', isOnline, status.course || 0);

    if (this.markers[device.id]) {
      // Atualizar posição com animação suave
      this.markers[device.id].setLatLng([lat, lng]);
      this.markers[device.id].setIcon(icon);
    } else {
      // Criar novo marcador
      const marker = L.marker([lat, lng], { icon, riseOnHover: true })
        .addTo(this.map);

      marker.on('click', () => {
        this.selectedDeviceId = device.id;
        this.showDevicePopup(device);
        document.querySelectorAll('.device-card').forEach(c => c.classList.remove('active'));
        const card = document.querySelector(`[data-device-id="${device.id}"]`);
        if (card) card.classList.add('active');
      });

      this.markers[device.id] = marker;
    }

    // Atualizar popup se já estiver aberto
    this._updateMarkerPopup(device);
  },

  showDevicePopup(device) {
    const marker = this.markers[device.id];
    if (!marker) return;

    const status = device.device_status;
    const popup = L.popup({ maxWidth: 280 }).setContent(this._createPopupContent(device));
    marker.bindPopup(popup).openPopup();
  },

  _createPopupContent(device) {
    const s = device.device_status || {};
    const speed = s.speed || 0;
    const lastUpdate = s.last_update ? new Date(s.last_update).toLocaleString('pt-BR') : '---';
    const battery = s.battery_level != null ? `${s.battery_level}%` : '---';
    const ignition = s.ignition ? '🟢 Ligado' : '🔴 Desligado';

    return `
      <div class="popup-title">${this._escapeHtml(device.name)} ${device.plate ? `(${this._escapeHtml(device.plate)})` : ''}</div>
      <dl class="popup-info">
        <dt>Status:</dt><dd>${s.is_online ? '🟢 Online' : '🔴 Offline'}</dd>
        <dt>Velocidade:</dt><dd>${speed} km/h</dd>
        <dt>Ignição:</dt><dd>${ignition}</dd>
        <dt>Bateria:</dt><dd>${battery}</dd>
        <dt>Atualizado:</dt><dd>${lastUpdate}</dd>
      </dl>
    `;
  },

  _updateMarkerPopup(device) {
    const marker = this.markers[device.id];
    if (marker && marker.isPopupOpen()) {
      marker.getPopup().setContent(this._createPopupContent(device));
    }
  },

  _createDeviceIcon(type, isOnline, course) {
    const icons = {
      car: '🚗', truck: '🚛', motorcycle: '🏍️', bus: '🚌',
      van: '🚐', bike: '🚲', person: '🧑', default: '📍'
    };
    const emoji = icons[type] || icons.default;
    const color = isOnline ? '#34a853' : '#9e9e9e';

    return L.divIcon({
      html: `<div style="
        background: ${color};
        width: 36px; height: 36px;
        border-radius: 50%;
        display: flex; align-items: center; justify-content: center;
        font-size: 18px;
        border: 3px solid white;
        box-shadow: 0 2px 6px rgba(0,0,0,0.3);
        transform: rotate(${course}deg);
      ">${emoji}</div>`,
      className: 'device-marker',
      iconSize: [36, 36],
      iconAnchor: [18, 18],
      popupAnchor: [0, -20]
    });
  },

  /**
   * Centraliza mapa em um dispositivo
   */
  focusDevice(deviceId) {
    const marker = this.markers[deviceId];
    if (marker) {
      this.map.setView(marker.getLatLng(), 16);
      marker.openPopup();
    }
  },

  /**
   * Ajustar mapa para mostrar todos os dispositivos
   */
  fitAllDevices() {
    const markers = Object.values(this.markers);
    if (markers.length === 0) return;
    const group = L.featureGroup(markers);
    this.map.fitBounds(group.getBounds().pad(0.1));
  },

  /**
   * Remove marcador de um dispositivo
   */
  removeMarker(deviceId) {
    if (this.markers[deviceId]) {
      this.markers[deviceId].remove();
      delete this.markers[deviceId];
    }
  },

  /**
   * Desenha rota (polyline) no mapa
   */
  drawRoute(deviceId, positions, color = '#1a73e8') {
    this.clearRoute(deviceId);
    if (!positions || positions.length === 0) return;

    const latlngs = positions.map(p => [p.latitude, p.longitude]);
    const polyline = L.polyline(latlngs, {
      color,
      weight: 4,
      opacity: 0.8
    }).addTo(this.map);

    // Marcadores de início e fim
    const startIcon = L.divIcon({
      html: '<div style="background:#34a853;width:14px;height:14px;border-radius:50%;border:2px solid white;box-shadow:0 1px 4px rgba(0,0,0,.3)"></div>',
      className: '', iconSize: [14, 14], iconAnchor: [7, 7]
    });
    const endIcon = L.divIcon({
      html: '<div style="background:#ea4335;width:14px;height:14px;border-radius:50%;border:2px solid white;box-shadow:0 1px 4px rgba(0,0,0,.3)"></div>',
      className: '', iconSize: [14, 14], iconAnchor: [7, 7]
    });

    const startMarker = L.marker(latlngs[0], { icon: startIcon }).addTo(this.map);
    const endMarker = L.marker(latlngs[latlngs.length - 1], { icon: endIcon }).addTo(this.map);

    this.polylines[deviceId] = { polyline, startMarker, endMarker };
    this.map.fitBounds(polyline.getBounds().pad(0.1));

    return polyline;
  },

  clearRoute(deviceId) {
    const route = this.polylines[deviceId];
    if (route) {
      route.polyline.remove();
      route.startMarker.remove();
      route.endMarker.remove();
      delete this.polylines[deviceId];
    }
  },

  clearAllRoutes() {
    Object.keys(this.polylines).forEach(id => this.clearRoute(id));
  },

  /**
   * Adiciona cerca virtual ao mapa
   */
  addGeofence(geofence) {
    this.removeGeofence(geofence.id);

    let layer;
    if (geofence.type === 'circle') {
      layer = L.circle([geofence.center_lat, geofence.center_lng], {
        radius: geofence.radius,
        color: '#1a73e8',
        fillColor: '#1a73e8',
        fillOpacity: 0.1,
        weight: 2,
        dashArray: '5, 5'
      }).addTo(this.map);
    } else if (geofence.type === 'polygon' && geofence.polygon_points) {
      const points = geofence.polygon_points.map(p => [p.lat, p.lng]);
      layer = L.polygon(points, {
        color: '#1a73e8',
        fillColor: '#1a73e8',
        fillOpacity: 0.1,
        weight: 2,
        dashArray: '5, 5'
      }).addTo(this.map);
    }

    if (layer) {
      layer.bindTooltip(geofence.name, { permanent: false });
      this.geofenceLayers[geofence.id] = layer;
    }
  },

  removeGeofence(geofenceId) {
    if (this.geofenceLayers[geofenceId]) {
      this.geofenceLayers[geofenceId].remove();
      delete this.geofenceLayers[geofenceId];
    }
  },

  invalidateSize() {
    if (this.map) {
      setTimeout(() => this.map.invalidateSize(), 100);
    }
  },

  _escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
};
