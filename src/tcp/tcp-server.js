/**
 * Servidor TCP para receber dados dos rastreadores GT06
 */

const net = require('net');
const GT06Parser = require('../protocols/gt06');
const supabase = require('../config/supabase');

// Armazena conexões ativas: imei -> socket
const activeConnections = new Map();

// Callback para notificar WebSocket de novas posições
let onPositionUpdate = null;
let onDeviceStatusChange = null;

function setCallbacks(callbacks) {
  onPositionUpdate = callbacks.onPositionUpdate;
  onDeviceStatusChange = callbacks.onDeviceStatusChange;
}

function createTCPServer() {
  const server = net.createServer((socket) => {
    let deviceImei = null;
    let buffer = Buffer.alloc(0);

    const remoteAddr = `${socket.remoteAddress}:${socket.remotePort}`;
    console.log(`[TCP] Nova conexão: ${remoteAddr}`);

    socket.setTimeout(300000); // 5 min timeout

    socket.on('data', async (data) => {
      // Acumular dados no buffer
      buffer = Buffer.concat([buffer, data]);

      try {
        const packets = GT06Parser.parse(buffer);
        // Limpar buffer após parse bem-sucedido
        buffer = Buffer.alloc(0);

        for (const packet of packets) {
          await handlePacket(socket, packet, deviceImei, remoteAddr, (imei) => {
            deviceImei = imei;
          });
        }
      } catch (err) {
        console.error(`[TCP] Erro ao processar dados de ${remoteAddr}:`, err.message);
      }
    });

    socket.on('timeout', () => {
      console.log(`[TCP] Timeout: ${remoteAddr} (IMEI: ${deviceImei})`);
      socket.destroy();
    });

    socket.on('close', async () => {
      console.log(`[TCP] Desconectado: ${remoteAddr} (IMEI: ${deviceImei})`);
      if (deviceImei) {
        activeConnections.delete(deviceImei);
        await updateDeviceOnlineStatus(deviceImei, false);
      }
    });

    socket.on('error', (err) => {
      console.error(`[TCP] Erro socket ${remoteAddr}:`, err.message);
    });
  });

  return server;
}

async function handlePacket(socket, packet, currentImei, remoteAddr, setImei) {
  console.log(`[TCP] Pacote ${packet.type} de ${remoteAddr}`);

  switch (packet.type) {
    case 'login': {
      const { imei, serialNumber } = packet;
      console.log(`[TCP] Login IMEI: ${imei}`);
      setImei(imei);
      activeConnections.set(imei, socket);

      // Responder com ACK de login
      const response = GT06Parser.createLoginResponse(serialNumber);
      socket.write(response);

      // Atualizar status online no banco
      await updateDeviceOnlineStatus(imei, true);
      break;
    }

    case 'heartbeat': {
      const response = GT06Parser.createHeartbeatResponse(packet.serialNumber);
      socket.write(response);

      if (currentImei) {
        await updateDeviceHeartbeat(currentImei, packet);
      }
      break;
    }

    case 'gps':
    case 'gps_lbs_merged':
    case 'gps_lbs_status': {
      if (currentImei && packet.gpsValid && packet.latitude && packet.longitude) {
        await savePosition(currentImei, packet);
        await checkAlerts(currentImei, packet);
      }
      break;
    }

    case 'alarm': {
      if (currentImei) {
        if (packet.gpsValid && packet.latitude && packet.longitude) {
          await savePosition(currentImei, packet);
        }
        await saveAlert(currentImei, packet);
      }
      break;
    }

    case 'status': {
      if (currentImei) {
        await updateDeviceHeartbeat(currentImei, packet);
      }
      break;
    }
  }
}

/**
 * Salva posição GPS no banco de dados
 */
async function savePosition(imei, packet) {
  try {
    // Buscar device_id pelo IMEI
    const { data: device } = await supabase
      .from('devices')
      .select('id, overspeed_limit')
      .eq('imei', imei)
      .single();

    if (!device) {
      console.warn(`[TCP] Dispositivo não encontrado para IMEI: ${imei}`);
      return;
    }

    // Inserir posição
    const positionData = {
      device_id: device.id,
      latitude: packet.latitude,
      longitude: packet.longitude,
      speed: packet.speed || 0,
      course: packet.course || 0,
      satellites: packet.satellites || 0,
      gps_valid: packet.gpsValid,
      battery_level: packet.batteryLevel,
      ignition: packet.ignition,
      raw_data: packet.raw
    };

    await supabase.from('positions').insert(positionData);

    // Atualizar status do dispositivo (última posição)
    const statusData = {
      device_id: device.id,
      latitude: packet.latitude,
      longitude: packet.longitude,
      speed: packet.speed || 0,
      course: packet.course || 0,
      is_online: true,
      last_update: new Date().toISOString(),
      battery_level: packet.batteryLevel,
      ignition: packet.ignition
    };

    await supabase
      .from('device_status')
      .upsert(statusData, { onConflict: 'device_id' });

    // Notificar WebSocket
    if (onPositionUpdate) {
      onPositionUpdate({
        deviceId: device.id,
        imei,
        ...positionData,
        timestamp: packet.timestamp
      });
    }

    console.log(`[TCP] Posição salva: IMEI ${imei} → ${packet.latitude}, ${packet.longitude} (${packet.speed} km/h)`);
  } catch (err) {
    console.error('[TCP] Erro ao salvar posição:', err.message);
  }
}

/**
 * Atualiza status online/offline do dispositivo
 */
async function updateDeviceOnlineStatus(imei, isOnline) {
  try {
    const { data: device } = await supabase
      .from('devices')
      .select('id')
      .eq('imei', imei)
      .single();

    if (device) {
      await supabase
        .from('device_status')
        .upsert({
          device_id: device.id,
          is_online: isOnline,
          last_update: new Date().toISOString()
        }, { onConflict: 'device_id' });

      if (onDeviceStatusChange) {
        onDeviceStatusChange({ deviceId: device.id, imei, isOnline });
      }
    }
  } catch (err) {
    console.error('[TCP] Erro ao atualizar status:', err.message);
  }
}

/**
 * Atualiza heartbeat do dispositivo
 */
async function updateDeviceHeartbeat(imei, packet) {
  try {
    const { data: device } = await supabase
      .from('devices')
      .select('id')
      .eq('imei', imei)
      .single();

    if (device) {
      const updateData = {
        device_id: device.id,
        is_online: true,
        last_update: new Date().toISOString()
      };
      if (packet.batteryLevel !== undefined) updateData.battery_level = packet.batteryLevel;
      if (packet.ignition !== undefined) updateData.ignition = packet.ignition;

      await supabase
        .from('device_status')
        .upsert(updateData, { onConflict: 'device_id' });
    }
  } catch (err) {
    console.error('[TCP] Erro ao atualizar heartbeat:', err.message);
  }
}

/**
 * Verifica alertas (excesso de velocidade, cercas virtuais)
 */
async function checkAlerts(imei, packet) {
  try {
    const { data: device } = await supabase
      .from('devices')
      .select('id, overspeed_limit')
      .eq('imei', imei)
      .single();

    if (!device) return;

    // Verificar excesso de velocidade
    if (device.overspeed_limit > 0 && packet.speed > device.overspeed_limit) {
      await saveAlert(imei, {
        alarmType: 'overspeed',
        latitude: packet.latitude,
        longitude: packet.longitude,
        speed: packet.speed
      });
    }

    // Verificar cercas virtuais
    const { data: deviceGeofences } = await supabase
      .from('device_geofences')
      .select('*, geofence:geofences(*)')
      .eq('device_id', device.id);

    if (deviceGeofences) {
      for (const dg of deviceGeofences) {
        const gf = dg.geofence;
        if (!gf || !gf.is_active) continue;

        if (gf.type === 'circle') {
          const distance = haversine(
            packet.latitude, packet.longitude,
            gf.center_lat, gf.center_lng
          );
          const inside = distance <= gf.radius;

          // Simplificado: gera alerta se está dentro/fora
          if (inside && dg.alert_on_enter) {
            await saveAlert(imei, {
              alarmType: 'geofence_enter',
              latitude: packet.latitude,
              longitude: packet.longitude,
              speed: packet.speed
            });
          } else if (!inside && dg.alert_on_exit) {
            await saveAlert(imei, {
              alarmType: 'geofence_exit',
              latitude: packet.latitude,
              longitude: packet.longitude,
              speed: packet.speed
            });
          }
        } else if (gf.type === 'polygon' && Array.isArray(gf.polygon_points)) {
          const inside = pointInPolygon(packet.latitude, packet.longitude, gf.polygon_points);

          if (inside && dg.alert_on_enter) {
            await saveAlert(imei, {
              alarmType: 'geofence_enter',
              latitude: packet.latitude,
              longitude: packet.longitude,
              speed: packet.speed
            });
          } else if (!inside && dg.alert_on_exit) {
            await saveAlert(imei, {
              alarmType: 'geofence_exit',
              latitude: packet.latitude,
              longitude: packet.longitude,
              speed: packet.speed
            });
          }
        }
      }
    }
  } catch (err) {
    console.error('[TCP] Erro ao verificar alertas:', err.message);
  }
}

/**
 * Salva um alerta no banco de dados
 */
async function saveAlert(imei, packet) {
  try {
    const { data: device } = await supabase
      .from('devices')
      .select('id')
      .eq('imei', imei)
      .single();

    if (!device) return;

    const alertData = {
      device_id: device.id,
      type: packet.alarmType || 'unknown',
      latitude: packet.latitude,
      longitude: packet.longitude,
      speed: packet.speed,
      message: getAlertMessage(packet.alarmType, packet.speed)
    };

    await supabase.from('alerts').insert(alertData);

    // Notificar via WebSocket
    if (onPositionUpdate) {
      onPositionUpdate({ type: 'alert', ...alertData, imei });
    }

    console.log(`[TCP] Alerta salvo: ${packet.alarmType} para IMEI ${imei}`);
  } catch (err) {
    console.error('[TCP] Erro ao salvar alerta:', err.message);
  }
}

function getAlertMessage(type, speed) {
  const messages = {
    'sos': '🚨 Botão SOS pressionado!',
    'overspeed': `⚠️ Excesso de velocidade: ${speed} km/h`,
    'power_cut': '🔌 Alimentação cortada!',
    'low_battery': '🔋 Bateria baixa',
    'geofence_enter': '📍 Entrou na cerca virtual',
    'geofence_exit': '📍 Saiu da cerca virtual',
    'vibration': '📳 Vibração detectada'
  };
  return messages[type] || `Alerta: ${type}`;
}

/**
 * Calcula distância entre dois pontos (Haversine) em metros
 */
function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Ray-casting: verifica se ponto (lat, lng) está dentro de polígono
 */
function pointInPolygon(lat, lng, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const xi = points[i].lat, yi = points[i].lng;
    const xj = points[j].lat, yj = points[j].lng;
    const intersect = ((yi > lng) !== (yj > lng)) &&
      (lat < (xj - xi) * (lng - yi) / (yj - yi) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function getActiveConnections() {
  return activeConnections;
}

module.exports = { createTCPServer, setCallbacks, getActiveConnections };
