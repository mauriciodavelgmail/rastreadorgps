require('dotenv').config();
const express = require('express');
const http = require('http');
const path = require('path');
const cors = require('cors');

const { createTCPServer, setCallbacks } = require('./tcp/tcp-server');
const { createWSServer, broadcastToAll } = require('./ws/ws-server');
const supabase = require('./config/supabase');

// Rotas
const authRoutes = require('./routes/auth');
const deviceRoutes = require('./routes/devices');
const positionRoutes = require('./routes/positions');
const alertRoutes = require('./routes/alerts');
const geofenceRoutes = require('./routes/geofences');
const reportRoutes = require('./routes/reports');
const adminRoutes = require('./routes/admin');

const app = express();
const server = http.createServer(app);

// Middleware
app.use(cors());
app.use(express.json());

// Servir frontend estático
app.use(express.static(path.join(__dirname, '..', 'public')));

// Rotas da API
app.use('/api/auth', authRoutes);
app.use('/api/devices', deviceRoutes);
app.use('/api/positions', positionRoutes);
app.use('/api/alerts', alertRoutes);
app.use('/api/geofences', geofenceRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/admin', adminRoutes);

// Fallback para SPA
app.get('*', (req, res) => {
  if (!req.path.startsWith('/api')) {
    res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
  }
});

// WebSocket Server (mesmo HTTP server)
const wss = createWSServer(server);

// Servidor TCP para rastreadores
const tcpServer = createTCPServer();

// Conectar TCP -> WebSocket (quando o rastreador envia dados, notificar o frontend)
setCallbacks({
  onPositionUpdate: async (data) => {
    // Buscar o user_id do dispositivo para enviar para o frontend correto
    try {
      const { data: device } = await supabase
        .from('devices')
        .select('user_id')
        .eq('id', data.deviceId)
        .single();

      if (device) {
        const { broadcastToUser } = require('./ws/ws-server');
        broadcastToUser(device.user_id, {
          type: data.type === 'alert' ? 'alert' : 'position',
          data
        });
      }
    } catch (err) {
      console.error('[Server] Erro ao notificar WebSocket:', err.message);
    }
  },
  onDeviceStatusChange: async (data) => {
    try {
      const { data: device } = await supabase
        .from('devices')
        .select('user_id')
        .eq('id', data.deviceId)
        .single();

      if (device) {
        const { broadcastToUser } = require('./ws/ws-server');
        broadcastToUser(device.user_id, {
          type: 'status',
          data
        });
      }
    } catch (err) {
      console.error('[Server] Erro ao notificar status:', err.message);
    }
  }
});

// Iniciar servidores
const API_PORT = process.env.API_PORT || 3000;
const TCP_PORT = process.env.TCP_PORT || 7700;

server.listen(API_PORT, () => {
  console.log(`[API] Servidor HTTP/WS rodando na porta ${API_PORT}`);
  console.log(`[API] Frontend: http://localhost:${API_PORT}`);
});

tcpServer.listen(TCP_PORT, () => {
  console.log(`[TCP] Servidor TCP para rastreadores na porta ${TCP_PORT}`);
});

process.on('uncaughtException', (err) => {
  console.error('[Server] Erro não tratado:', err);
});
