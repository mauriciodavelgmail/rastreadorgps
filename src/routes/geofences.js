const express = require('express');
const supabase = require('../config/supabase');
const { authMiddleware: auth } = require('../middleware/auth');

const router = express.Router();

// GET /api/geofences - Listar cercas virtuais
router.get('/', auth, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('geofences')
      .select('*, device_geofences(device_id, alert_on_enter, alert_on_exit)')
      .eq('user_id', req.user.id)
      .order('name');

    if (error) return res.status(400).json({ error: error.message });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/geofences - Criar cerca virtual
router.post('/', auth, async (req, res) => {
  try {
    const { name, type, center_lat, center_lng, radius, polygon_points, devices } = req.body;

    if (!name) return res.status(400).json({ error: 'Nome é obrigatório' });

    const { data: geofence, error } = await supabase
      .from('geofences')
      .insert({
        user_id: req.user.id,
        name,
        type: type || 'circle',
        center_lat,
        center_lng,
        radius,
        polygon_points
      })
      .select()
      .single();

    if (error) return res.status(400).json({ error: error.message });

    // Vincular dispositivos
    if (devices && devices.length > 0) {
      const links = devices.map(d => ({
        device_id: d.device_id,
        geofence_id: geofence.id,
        alert_on_enter: d.alert_on_enter ?? true,
        alert_on_exit: d.alert_on_exit ?? true
      }));
      await supabase.from('device_geofences').insert(links);
    }

    res.status(201).json(geofence);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/geofences/:id
router.delete('/:id', auth, async (req, res) => {
  try {
    const { error } = await supabase
      .from('geofences')
      .delete()
      .eq('id', req.params.id)
      .eq('user_id', req.user.id);

    if (error) return res.status(400).json({ error: error.message });
    res.json({ message: 'Cerca virtual removida' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
