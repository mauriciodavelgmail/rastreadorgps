/**
 * Módulo de Relatórios
 */
const ReportsModule = {
  init() {
    document.getElementById('btn-report').addEventListener('click', () => this.generateReport());
    document.getElementById('report-period').addEventListener('change', (e) => {
      document.getElementById('report-custom-dates').style.display =
        e.target.value === 'custom' ? 'block' : 'none';
    });
  },

  _getPeriodDates(period) {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const yesterdayStart = new Date(todayStart);
    yesterdayStart.setDate(yesterdayStart.getDate() - 1);

    switch (period) {
      case 'today':
        return { from: todayStart.toISOString(), to: now.toISOString() };
      case 'yesterday':
        return { from: yesterdayStart.toISOString(), to: todayStart.toISOString() };
      case 'week': {
        const weekAgo = new Date(todayStart);
        weekAgo.setDate(weekAgo.getDate() - 7);
        return { from: weekAgo.toISOString(), to: now.toISOString() };
      }
      case 'month': {
        const monthAgo = new Date(todayStart);
        monthAgo.setDate(monthAgo.getDate() - 30);
        return { from: monthAgo.toISOString(), to: now.toISOString() };
      }
      case 'custom':
        return {
          from: new Date(document.getElementById('report-from').value).toISOString(),
          to: new Date(document.getElementById('report-to').value).toISOString()
        };
      default:
        return { from: todayStart.toISOString(), to: now.toISOString() };
    }
  },

  async generateReport() {
    const deviceId = document.getElementById('report-device').value;
    const period = document.getElementById('report-period').value;

    if (!deviceId) return App.toast('Selecione um veículo', 'warning');

    const { from, to } = this._getPeriodDates(period);
    const resultContainer = document.getElementById('report-result');

    try {
      resultContainer.innerHTML = '<div class="loading">Gerando relatório...</div>';
      resultContainer.style.display = 'block';

      const data = await API.getSummaryReport(deviceId, from, to);

      const s = data.summary || {};
      const fromDate = new Date(from).toLocaleDateString('pt-BR');
      const toDate = new Date(to).toLocaleDateString('pt-BR');

      resultContainer.innerHTML = `
        <div class="report-result">
          <h4 style="margin-bottom:4px">${this._escapeHtml(data.device?.name || 'Veículo')}</h4>
          <p style="font-size:12px;color:var(--text-secondary);margin-bottom:12px">${fromDate} até ${toDate}</p>

          <div class="report-stats">
            <div class="stat-card">
              <div class="stat-value">${s.totalDistance?.toFixed(1) || 0}</div>
              <div class="stat-label">km percorridos</div>
            </div>
            <div class="stat-card">
              <div class="stat-value">${s.maxSpeed || 0}</div>
              <div class="stat-label">km/h (máx)</div>
            </div>
            <div class="stat-card">
              <div class="stat-value">${s.avgSpeed || 0}</div>
              <div class="stat-label">km/h (média)</div>
            </div>
            <div class="stat-card">
              <div class="stat-value">${s.points || 0}</div>
              <div class="stat-label">posições</div>
            </div>
          </div>

          ${data.totalAlerts > 0 ? `
          <h4 style="margin-top:16px;margin-bottom:8px">Alertas (${data.totalAlerts})</h4>
          <div class="report-stats">
            ${Object.entries(data.alertCount || {}).map(([type, count]) => `
              <div class="stat-card">
                <div class="stat-value">${count}</div>
                <div class="stat-label">${this._getAlertLabel(type)}</div>
              </div>
            `).join('')}
          </div>` : '<p style="font-size:13px;color:var(--text-secondary);margin-top:12px">✅ Nenhum alerta no período</p>'}

          <button class="btn btn-primary btn-block" style="margin-top:16px" onclick="ReportsModule.showRouteOnMap('${deviceId}', '${from}', '${to}')">
            <span class="material-icons-outlined">map</span> Ver Rota no Mapa
          </button>
        </div>`;
    } catch (err) {
      resultContainer.innerHTML = `<div class="alert alert-error">${this._escapeHtml(err.message)}</div>`;
    }
  },

  async showRouteOnMap(deviceId, from, to) {
    try {
      const data = await API.getTripReport(deviceId, from, to);
      if (data.positions && data.positions.length > 0) {
        MapModule.clearAllRoutes();
        MapModule.drawRoute('report', data.positions, '#9c27b0');
        App.toast(`Rota exibida: ${data.positions.length} pontos`, 'success');
      } else {
        App.toast('Nenhuma posição no período', 'warning');
      }
    } catch (err) {
      App.toast(err.message, 'error');
    }
  },

  _getAlertLabel(type) {
    const labels = {
      overspeed: 'Excesso Vel.',
      sos: 'SOS',
      geofence_enter: 'Entrou cerca',
      geofence_exit: 'Saiu cerca',
      low_battery: 'Bateria baixa',
      power_cut: 'Corte energia'
    };
    return labels[type] || type;
  },

  _escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
};
