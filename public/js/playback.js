/**
 * Módulo de Playback (Reprodução de rotas)
 */
const PlaybackModule = {
  positions: [],
  currentIndex: 0,
  isPlaying: false,
  intervalId: null,
  playbackMarker: null,
  playbackTrail: null,
  speed: 10,

  init() {
    document.getElementById('btn-playback').addEventListener('click', () => this.startPlayback());
    document.getElementById('playback-play').addEventListener('click', () => this.play());
    document.getElementById('playback-pause').addEventListener('click', () => this.pause());
    document.getElementById('playback-stop').addEventListener('click', () => this.stop());

    const speedSlider = document.getElementById('playback-speed');
    speedSlider.addEventListener('input', (e) => {
      this.speed = parseInt(e.target.value);
      document.getElementById('playback-speed-label').textContent = `${this.speed}x`;
      if (this.isPlaying) {
        this.pause();
        this.play();
      }
    });
  },

  async startPlayback() {
    const deviceId = document.getElementById('playback-device').value;
    const from = document.getElementById('playback-from').value;
    const to = document.getElementById('playback-to').value;

    if (!deviceId) return App.toast('Selecione um veículo', 'warning');
    if (!from || !to) return App.toast('Selecione o período', 'warning');

    try {
      const fromISO = new Date(from).toISOString();
      const toISO = new Date(to).toISOString();

      App.toast('Carregando rota...', 'info');
      const result = await API.getTripReport(deviceId, fromISO, toISO);

      if (!result.positions || result.positions.length === 0) {
        return App.toast('Nenhuma posição encontrada no período', 'warning');
      }

      this.positions = result.positions;
      this.currentIndex = 0;

      // Mostrar rota no mapa
      MapModule.clearAllRoutes();
      MapModule.drawRoute('playback', this.positions, '#1a73e8');

      // Mostrar stats
      this.showStats(result.summary);
      document.getElementById('playback-info').style.display = 'block';

      // Iniciar reprodução
      this.play();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  },

  async quickPlayback(deviceId) {
    // Playback do dia atual
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    document.getElementById('playback-device').value = deviceId;
    document.getElementById('playback-from').value = this._toLocalDatetime(todayStart);
    document.getElementById('playback-to').value = this._toLocalDatetime(now);

    // Trocar para aba de playback
    App.switchTab('playback');
    await this.startPlayback();
  },

  showStats(summary) {
    const container = document.getElementById('playback-stats');
    container.innerHTML = `
      <div class="stat-row"><span>Distância:</span><strong>${summary.totalDistance?.toFixed(1) || 0} km</strong></div>
      <div class="stat-row"><span>Vel. Máxima:</span><strong>${summary.maxSpeed || 0} km/h</strong></div>
      <div class="stat-row"><span>Vel. Média:</span><strong>${summary.avgSpeed || 0} km/h</strong></div>
      <div class="stat-row"><span>Pontos:</span><strong>${summary.points || 0}</strong></div>
    `;
  },

  play() {
    if (this.positions.length === 0) return;
    this.isPlaying = true;

    if (this.intervalId) clearInterval(this.intervalId);

    this.intervalId = setInterval(() => {
      if (this.currentIndex >= this.positions.length) {
        this.pause();
        return;
      }

      const pos = this.positions[this.currentIndex];
      this._updatePlaybackMarker(pos);
      this._updateProgress();
      this.currentIndex++;
    }, 1000 / this.speed);
  },

  pause() {
    this.isPlaying = false;
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  },

  stop() {
    this.pause();
    this.currentIndex = 0;
    this._updateProgress();

    if (this.playbackMarker) {
      this.playbackMarker.remove();
      this.playbackMarker = null;
    }
    if (this.playbackTrail) {
      this.playbackTrail.remove();
      this.playbackTrail = null;
    }

    MapModule.clearRoute('playback');
    document.getElementById('playback-info').style.display = 'none';
  },

  _updatePlaybackMarker(pos) {
    const latlng = [pos.latitude, pos.longitude];

    if (!this.playbackMarker) {
      const icon = L.divIcon({
        html: `<div style="
          background: #1a73e8;
          width: 20px; height: 20px;
          border-radius: 50%;
          border: 3px solid white;
          box-shadow: 0 2px 6px rgba(0,0,0,0.4);
        "></div>`,
        className: '',
        iconSize: [20, 20],
        iconAnchor: [10, 10]
      });
      this.playbackMarker = L.marker(latlng, { icon, zIndexOffset: 1000 }).addTo(MapModule.map);
    } else {
      this.playbackMarker.setLatLng(latlng);
    }

    // Atualizar popup do marcador
    const time = new Date(pos.created_at).toLocaleString('pt-BR');
    this.playbackMarker.bindTooltip(
      `${pos.speed || 0} km/h | ${time}`,
      { permanent: true, direction: 'top', offset: [0, -12] }
    );

    // Trail animado
    if (!this.playbackTrail) {
      this.playbackTrail = L.polyline([], { color: '#ea4335', weight: 3, opacity: 0.7 }).addTo(MapModule.map);
    }
    this.playbackTrail.addLatLng(latlng);
  },

  _updateProgress() {
    const progress = this.positions.length > 0 ? (this.currentIndex / this.positions.length) * 100 : 0;
    document.getElementById('playback-progress').style.width = `${progress}%`;
  },

  _toLocalDatetime(date) {
    const offset = date.getTimezoneOffset();
    const local = new Date(date.getTime() - offset * 60000);
    return local.toISOString().slice(0, 16);
  }
};
