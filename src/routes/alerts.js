const express = require('express');
const supabase = require('../config/supabase');
const { authMiddleware: auth } = require('../middleware/auth');

const router = express.Router();

// GET /api/alerts - Listar alertas do usuário
router.get('/', auth, async (req, res) => {
  try {
    const { unread, limit: queryLimit, deviceId } = req.query;

    // Buscar IDs dos dispositivos do usuário
    const { data: devices } = await supabase
      .from('devices')
      .select('id')
      .eq('user_id', req.user.id);

    const deviceIds = devices.map(d => d.id);
    if (deviceIds.length === 0) return res.json([]);

    let query = supabase
      .from('alerts')
      .select('*, device:devices(name, plate, imei)')
      .in('device_id', deviceIds)
      .order('created_at', { ascending: false });

    if (unread === 'true') query = query.eq('is_read', false);
    if (deviceId) query = query.eq('device_id', deviceId);

    const limit = Math.min(parseInt(queryLimit) || 50, 200);
    query = query.limit(limit);

    const { data, error } = await query;
    if (error) return res.status(400).json({ error: error.message });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/alerts/:id/read - Marcar alerta como lido
router.put('/:id/read', auth, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('alerts')
      .update({ is_read: true })
      .eq('id', req.params.id)
      .select()
      .single();

    if (error) return res.status(400).json({ error: error.message });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/alerts/read-all - Marcar todos como lidos
router.put('/read-all', auth, async (req, res) => {
  try {
    const { data: devices } = await supabase
      .from('devices')
      .select('id')
      .eq('user_id', req.user.id);

    const deviceIds = devices.map(d => d.id);

    const { error } = await supabase
      .from('alerts')
      .update({ is_read: true })
      .in('device_id', deviceIds)
      .eq('is_read', false);

    if (error) return res.status(400).json({ error: error.message });
    res.json({ message: 'Todos os alertas marcados como lidos' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
