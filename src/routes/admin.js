const express = require('express');
const bcrypt = require('bcryptjs');
const supabase = require('../config/supabase');
const { authMiddleware, adminMiddleware } = require('../middleware/auth');

const router = express.Router();

// Todas as rotas exigem admin
router.use(authMiddleware, adminMiddleware);

// GET /api/admin/users - Listar todos os clientes
router.get('/users', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('users')
      .select('id, name, email, phone, role, is_active, created_at')
      .order('name');

    if (error) return res.status(400).json({ error: error.message });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/admin/users - Criar novo cliente
router.post('/users', async (req, res) => {
  try {
    const { name, email, password, phone } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Nome, email e senha são obrigatórios' });
    }

    // Criar usuário no Supabase Auth
    const { data: authData, error: authError } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true
    });

    if (authError) return res.status(400).json({ error: authError.message });

    // Criar perfil na tabela users como client
    const { data: user, error: profileError } = await supabase
      .from('users')
      .insert({
        id: authData.user.id,
        name,
        email,
        phone: phone || null,
        role: 'client'
      })
      .select()
      .single();

    if (profileError) return res.status(400).json({ error: profileError.message });

    res.status(201).json(user);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/admin/users/:id - Editar cliente
router.put('/users/:id', async (req, res) => {
  try {
    const { name, phone, is_active } = req.body;

    const updateData = {};
    if (name !== undefined) updateData.name = name;
    if (phone !== undefined) updateData.phone = phone;
    if (is_active !== undefined) updateData.is_active = is_active;

    const { data, error } = await supabase
      .from('users')
      .update(updateData)
      .eq('id', req.params.id)
      .neq('role', 'admin')
      .select()
      .single();

    if (error) return res.status(400).json({ error: error.message });
    if (!data) return res.status(404).json({ error: 'Usuário não encontrado' });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/admin/users/:id/password - Redefinir senha do cliente
router.put('/users/:id/password', async (req, res) => {
  try {
    const { password } = req.body;
    if (!password || password.length < 6) {
      return res.status(400).json({ error: 'Senha deve ter no mínimo 6 caracteres' });
    }

    const { error } = await supabase.auth.admin.updateUserById(req.params.id, { password });
    if (error) return res.status(400).json({ error: error.message });

    res.json({ message: 'Senha redefinida com sucesso' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/admin/users/:id - Remover cliente
router.delete('/users/:id', async (req, res) => {
  try {
    // Não permitir remover admin
    const { data: user } = await supabase
      .from('users')
      .select('role')
      .eq('id', req.params.id)
      .single();

    if (!user) return res.status(404).json({ error: 'Usuário não encontrado' });
    if (user.role === 'admin') return res.status(403).json({ error: 'Não é possível remover administrador' });

    // Remove do auth (cascade remove da tabela users)
    const { error } = await supabase.auth.admin.deleteUser(req.params.id);
    if (error) return res.status(400).json({ error: error.message });

    res.json({ message: 'Usuário removido com sucesso' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/admin/devices - Listar TODOS os dispositivos (admin)
router.get('/devices', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('devices')
      .select('*, device_status(*), user:users(id, name, email)')
      .order('name');

    if (error) return res.status(400).json({ error: error.message });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/admin/devices - Criar dispositivo vinculado a um cliente
router.post('/devices', async (req, res) => {
  try {
    const { user_id, imei, name, plate, category, icon, sim_number, device_type, overspeed_limit } = req.body;
    if (!user_id || !imei || !name) {
      return res.status(400).json({ error: 'user_id, IMEI e nome são obrigatórios' });
    }

    const { data, error } = await supabase
      .from('devices')
      .insert({
        user_id,
        imei,
        name,
        plate: plate || null,
        category: category || 'car',
        icon: icon || 'car',
        sim_number: sim_number || null,
        device_type: device_type || 'GT06',
        overspeed_limit: overspeed_limit || 0
      })
      .select()
      .single();

    if (error) return res.status(400).json({ error: error.message });

    // Criar entrada em device_status
    await supabase.from('device_status').insert({ device_id: data.id });

    res.status(201).json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/admin/devices/:id - Atualizar qualquer campo do dispositivo (admin)
router.put('/devices/:id', async (req, res) => {
  try {
    const { user_id, name, plate, category, icon, sim_number, overspeed_limit, is_active } = req.body;

    const updateData = {};
    if (user_id !== undefined) updateData.user_id = user_id;
    if (name !== undefined) updateData.name = name;
    if (plate !== undefined) updateData.plate = plate;
    if (category !== undefined) updateData.category = category;
    if (icon !== undefined) updateData.icon = icon;
    if (sim_number !== undefined) updateData.sim_number = sim_number;
    if (overspeed_limit !== undefined) updateData.overspeed_limit = overspeed_limit;
    if (is_active !== undefined) updateData.is_active = is_active;

    const { data, error } = await supabase
      .from('devices')
      .update(updateData)
      .eq('id', req.params.id)
      .select()
      .single();

    if (error) return res.status(400).json({ error: error.message });
    if (!data) return res.status(404).json({ error: 'Dispositivo não encontrado' });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/admin/devices/:id - Remover dispositivo (admin)
router.delete('/devices/:id', async (req, res) => {
  try {
    const { error } = await supabase
      .from('devices')
      .delete()
      .eq('id', req.params.id);

    if (error) return res.status(400).json({ error: error.message });
    res.json({ message: 'Dispositivo removido' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
