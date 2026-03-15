const express = require('express');
const supabase = require('../config/supabase');
const { authMiddleware: auth, adminMiddleware: admin } = require('../middleware/auth');

const router = express.Router();

// GET /api/devices - Listar dispositivos do usuário (cliente vê SÓ os seus)
router.get('/', auth, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('devices')
      .select('*, device_status(*)')
      .eq('user_id', req.user.id)
      .order('name');

    if (error) return res.status(400).json({ error: error.message });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/devices/:id - Cliente pode atualizar apenas nome e categoria
router.put('/:id', auth, async (req, res) => {
  try {
    const { name, category } = req.body;
    const updateData = {};
    if (name !== undefined) updateData.name = name;
    if (category !== undefined) updateData.category = category;

    const { data, error } = await supabase
      .from('devices')
      .update(updateData)
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .select()
      .single();

    if (error) return res.status(400).json({ error: error.message });
    if (!data) return res.status(404).json({ error: 'Dispositivo não encontrado' });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/devices/:id/command - Enviar comando ao dispositivo (block/unblock)
router.post('/:id/command', auth, async (req, res) => {
  try {
    const { command_type } = req.body;
    if (!['block', 'unblock'].includes(command_type)) {
      return res.status(400).json({ error: 'Tipo de comando inválido (block ou unblock)' });
    }

    // Verificar se dispositivo pertence ao usuário
    const { data: device } = await supabase
      .from('devices')
      .select('id, imei, sim_number')
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .single();

    if (!device) return res.status(404).json({ error: 'Dispositivo não encontrado' });

    const command = command_type === 'block' ? 'stop123456' : 'resume123456';

    // Tentar enviar via TCP se o dispositivo estiver conectado
    const { getActiveConnections } = require('../tcp/tcp-server');
    const connections = getActiveConnections();
    let sentViaTcp = false;

    for (const [, conn] of connections) {
      if (conn.imei === device.imei && conn.socket && !conn.socket.destroyed) {
        try {
          const cmdBuffer = buildServerCommand(command, conn.serialNumber || 1);
          conn.socket.write(cmdBuffer);
          sentViaTcp = true;
        } catch (err) {
          console.error('[CMD] Erro ao enviar via TCP:', err.message);
        }
        break;
      }
    }

    // Atualizar estado de bloqueio no banco
    await supabase
      .from('devices')
      .update({ is_blocked: command_type === 'block' })
      .eq('id', device.id);

    // Registrar no log
    await supabase.from('command_logs').insert({
      device_id: device.id,
      user_id: req.user.id,
      command,
      command_type,
      sent_via: sentViaTcp ? 'tcp' : 'sms',
      status: sentViaTcp ? 'sent' : 'pending'
    });

    res.json({
      message: sentViaTcp
        ? `Comando "${command_type}" enviado via TCP`
        : `Dispositivo offline. Envie via SMS para ${device.sim_number || 'o chip'}: ${command}`,
      sent_via: sentViaTcp ? 'tcp' : 'pending',
      sms_command: sentViaTcp ? null : command,
      sim_number: sentViaTcp ? null : device.sim_number
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Monta pacote de comando do servidor para GT06 (protocol 0x80)
 */
function buildServerCommand(commandStr, serial) {
  const cmdBytes = Buffer.from(commandStr, 'ascii');
  const serverFlagBits = Buffer.from([0x00, 0x00, 0x00, 0x01]); // GPRS ack needed
  const cmdLenBuf = Buffer.alloc(4);
  cmdLenBuf.writeUInt32BE(cmdBytes.length, 0);

  // Content = serverFlagBits + cmdLength + cmdContent
  const content = Buffer.concat([serverFlagBits, cmdLenBuf, cmdBytes]);

  // Length = protocol(1) + content + serial(2) + crc(2)
  const length = 1 + content.length + 2 + 2;
  const protocol = 0x80;

  // Build packet without CRC
  const serialBuf = Buffer.alloc(2);
  serialBuf.writeUInt16BE(serial & 0xFFFF, 0);

  const packet = Buffer.concat([
    Buffer.from([0x78, 0x78]),
    Buffer.from([length]),
    Buffer.from([protocol]),
    content,
    serialBuf
  ]);

  // CRC16-ITU (same as GT06 protocol)
  const crcData = packet.slice(2); // from length to serial
  const crc = crc16itu(crcData);
  const crcBuf = Buffer.alloc(2);
  crcBuf.writeUInt16BE(crc, 0);

  return Buffer.concat([packet, crcBuf, Buffer.from([0x0D, 0x0A])]);
}

function crc16itu(data) {
  let crc = 0xFFFF;
  for (let i = 0; i < data.length; i++) {
    crc ^= data[i];
    for (let j = 0; j < 8; j++) {
      if (crc & 1) {
        crc = (crc >> 1) ^ 0x8408;
      } else {
        crc >>= 1;
      }
    }
  }
  return crc ^ 0xFFFF;
}

module.exports = router;
