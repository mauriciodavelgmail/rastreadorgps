const { WebSocketServer } = require('ws');
const jwt = require('jsonwebtoken');
const url = require('url');

// Armazena clientes autenticados: userId -> Set<ws>
const clients = new Map();

function createWSServer(server) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    // Autenticar via query param token
    const params = url.parse(req.url, true).query;
    const token = params.token;

    if (!token) {
      ws.close(4001, 'Token não fornecido');
      return;
    }

    let user;
    try {
      user = jwt.verify(token, process.env.JWT_SECRET);
    } catch {
      ws.close(4001, 'Token inválido');
      return;
    }

    const userId = user.id;
    console.log(`[WS] Cliente conectado: ${userId}`);

    // Adicionar cliente ao mapa
    if (!clients.has(userId)) {
      clients.set(userId, new Set());
    }
    clients.get(userId).add(ws);

    ws.on('close', () => {
      console.log(`[WS] Cliente desconectado: ${userId}`);
      const userClients = clients.get(userId);
      if (userClients) {
        userClients.delete(ws);
        if (userClients.size === 0) {
          clients.delete(userId);
        }
      }
    });

    ws.on('error', (err) => {
      console.error(`[WS] Erro:`, err.message);
    });

    // Enviar confirmação de conexão
    ws.send(JSON.stringify({ type: 'connected', message: 'Conexão estabelecida' }));
  });

  return wss;
}

/**
 * Envia dados para todos os clientes WebSocket de um usuário
 */
function broadcastToUser(userId, data) {
  const userClients = clients.get(userId);
  if (!userClients) return;

  const message = JSON.stringify(data);
  for (const ws of userClients) {
    if (ws.readyState === 1) { // OPEN
      ws.send(message);
    }
  }
}

/**
 * Envia dados para todos os clientes WebSocket
 */
function broadcastToAll(data) {
  const message = JSON.stringify(data);
  for (const [, userClients] of clients) {
    for (const ws of userClients) {
      if (ws.readyState === 1) {
        ws.send(message);
      }
    }
  }
}

module.exports = { createWSServer, broadcastToUser, broadcastToAll, clients };
