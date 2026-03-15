const express = require('express');
const supabase = require('../config/supabase');
const { authMiddleware: auth } = require('../middleware/auth');

const router = express.Router();

// GET /api/reports/trips/:deviceId - Relatório de viagens
router.get('/trips/:deviceId', auth, async (req, res) => {
  try {
    const { deviceId } = req.params;
    const { from, to } = req.query;

    // Verificar permissão
    const { data: device } = await supabase
      .from('devices')
      .select('id')
      .eq('id', deviceId)
      .eq('user_id', req.user.id)
      .single();

    if (!device) return res.status(404).json({ error: 'Dispositivo não encontrado' });

    let query = supabase
      .from('positions')
      .select('latitude, longitude, speed, created_at, ignition')
      .eq('device_id', deviceId)
      .order('created_at', { ascending: true });

    if (from) query = query.gte('created_at', from);
    if (to) query = query.lte('created_at', to);
    query = query.limit(5000);

    const { data: positions, error } = await query;
    if (error) return res.status(400).json({ error: error.message });

    // Calcular resumo
    const summary = calculateTripSummary(positions);
    res.json({ positions, summary });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/reports/summary/:deviceId - Resumo do dispositivo
router.get('/summary/:deviceId', auth, async (req, res) => {
  try {
    const { deviceId } = req.params;
    const { from, to } = req.query;

    const { data: device } = await supabase
      .from('devices')
      .select('id, name, plate')
      .eq('id', deviceId)
      .eq('user_id', req.user.id)
      .single();

    if (!device) return res.status(404).json({ error: 'Dispositivo não encontrado' });

    // Buscar posições do período
    let query = supabase
      .from('positions')
      .select('latitude, longitude, speed, created_at')
      .eq('device_id', deviceId)
      .order('created_at', { ascending: true });

    if (from) query = query.gte('created_at', from);
    if (to) query = query.lte('created_at', to);
    query = query.limit(5000);

    const { data: positions } = await query;

    // Buscar alertas do período
    let alertQuery = supabase
      .from('alerts')
      .select('type, created_at')
      .eq('device_id', deviceId);

    if (from) alertQuery = alertQuery.gte('created_at', from);
    if (to) alertQuery = alertQuery.lte('created_at', to);

    const { data: alerts } = await alertQuery;

    const summary = calculateTripSummary(positions || []);
    const alertCount = {};
    (alerts || []).forEach(a => {
      alertCount[a.type] = (alertCount[a.type] || 0) + 1;
    });

    res.json({
      device,
      summary,
      alertCount,
      totalAlerts: (alerts || []).length
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

function calculateTripSummary(positions) {
  if (!positions || positions.length === 0) {
    return { totalDistance: 0, maxSpeed: 0, avgSpeed: 0, totalTime: 0, movingTime: 0, stoppedTime: 0 };
  }

  let totalDistance = 0;
  let maxSpeed = 0;
  let speedSum = 0;
  let movingPoints = 0;

  for (let i = 1; i < positions.length; i++) {
    const prev = positions[i - 1];
    const curr = positions[i];

    totalDistance += haversine(prev.latitude, prev.longitude, curr.latitude, curr.longitude);

    if (curr.speed > maxSpeed) maxSpeed = curr.speed;
    if (curr.speed > 2) {
      speedSum += curr.speed;
      movingPoints++;
    }
  }

  const firstTime = new Date(positions[0].created_at).getTime();
  const lastTime = new Date(positions[positions.length - 1].created_at).getTime();
  const totalTime = (lastTime - firstTime) / 1000; // segundos

  return {
    totalDistance: Math.round(totalDistance) / 1000, // km
    maxSpeed,
    avgSpeed: movingPoints > 0 ? Math.round(speedSum / movingPoints) : 0,
    totalTime,
    points: positions.length
  };
}

function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

module.exports = router;
