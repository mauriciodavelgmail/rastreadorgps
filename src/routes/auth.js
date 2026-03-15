const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const supabase = require('../config/supabase');

const router = express.Router();

// POST /api/auth/setup - Criação do primeiro administrador (só funciona se não existir nenhum admin)
router.post('/setup', async (req, res) => {
  try {
    // Verificar se já existe admin
    const { data: existingAdmin } = await supabase
      .from('users')
      .select('id')
      .eq('role', 'admin')
      .limit(1);

    if (existingAdmin && existingAdmin.length > 0) {
      return res.status(403).json({ error: 'Administrador já configurado. Use o login.' });
    }

    const { name, email, password } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Nome, email e senha são obrigatórios' });
    }

    // Criar admin no Supabase Auth
    const { data: authData, error: authError } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true
    });

    if (authError) return res.status(400).json({ error: authError.message });

    // Criar perfil admin
    const { error: profileError } = await supabase
      .from('users')
      .insert({ id: authData.user.id, name, email, role: 'admin' });

    if (profileError) return res.status(400).json({ error: profileError.message });

    const token = jwt.sign(
      { id: authData.user.id, email, role: 'admin' },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({ token, user: { id: authData.user.id, name, email, role: 'admin' } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email e senha são obrigatórios' });
    }

    // Autenticar com Supabase Auth
    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (authError) {
      return res.status(401).json({ error: 'Email ou senha inválidos' });
    }

    // Buscar perfil do usuário
    const { data: user } = await supabase
      .from('users')
      .select('*')
      .eq('id', authData.user.id)
      .single();

    if (!user) {
      return res.status(401).json({ error: 'Perfil de usuário não encontrado' });
    }

    if (!user.is_active) {
      return res.status(403).json({ error: 'Conta desativada. Contate o administrador.' });
    }

    const token = jwt.sign(
      { id: authData.user.id, email, name: user.name, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({ token, user: { id: authData.user.id, name: user.name, email, role: user.role } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/auth/check-setup - Verifica se já existe admin configurado
router.get('/check-setup', async (req, res) => {
  try {
    const { data } = await supabase
      .from('users')
      .select('id')
      .eq('role', 'admin')
      .limit(1);

    res.json({ hasAdmin: data && data.length > 0 });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
