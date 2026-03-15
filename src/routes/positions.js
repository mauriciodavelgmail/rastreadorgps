const express = require('express');
const supabase = require('../config/supabase');
const { authMiddleware: auth } = require('../middleware/auth');

const router = express.Router();

// GET /api/positions/:deviceId - Histórico de posições
router.get('/:deviceId', auth, async (req, res) => {
  try {
    const { deviceId } = req.params;
    const { from, to, limit: queryLimit } = req.query;

    // Verificar se o dispositivo pertence ao usuário
    const { data: device } = await supabase
      .from('devices')
      .select('id')
      .eq('id', deviceId)
      .eq('user_id', req.user.id)
      .single();

    if (!device) return res.status(404).json({ error: 'Dispositivo não encontrado' });

    let query = supabase
      .from('positions')
      .select('*')
      .eq('device_id', deviceId)
      .order('created_at', { ascending: true });

    if (from) query = query.gte('created_at', from);
    if (to) query = query.lte('created_at', to);

    const limit = Math.min(parseInt(queryLimit) || 1000, 5000);
    query = query.limit(limit);

    const { data, error } = await query;
    if (error) return res.status(400).json({ error: error.message });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/positions/:deviceId/last - Última posição
router.get('/:deviceId/last', auth, async (req, res) => {
  try {
    const { deviceId } = req.params;

    const { data: device } = await supabase
      .from('devices')
      .select('id')
      .eq('id', deviceId)
      .eq('user_id', req.user.id)
      .single();

    if (!device) return res.status(404).json({ error: 'Dispositivo não encontrado' });

    const { data, error } = await supabase
      .from('device_status')
      .select('*')
      .eq('device_id', deviceId)
      .single();

    if (error) return res.status(400).json({ error: error.message });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
