-- ============================================
-- Schema do Banco de Dados - Rastreador GPS
-- Execute no SQL Editor do Supabase
-- ============================================

-- Tabela de usuários (complementa auth.users do Supabase)
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  role TEXT NOT NULL DEFAULT 'client' CHECK (role IN ('admin', 'client')),
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Tabela de dispositivos (rastreadores)
CREATE TABLE IF NOT EXISTS public.devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
  imei TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  plate TEXT,
  category TEXT DEFAULT 'car' CHECK (category IN ('car', 'truck', 'motorcycle', 'bus', 'van', 'other')),
  icon TEXT DEFAULT 'car',
  sim_number TEXT,
  device_type TEXT DEFAULT 'GT06',
  overspeed_limit INTEGER DEFAULT 0,
  is_blocked BOOLEAN DEFAULT FALSE,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Tabela de posições GPS (dados de localização)
CREATE TABLE IF NOT EXISTS public.positions (
  id BIGSERIAL PRIMARY KEY,
  device_id UUID REFERENCES public.devices(id) ON DELETE CASCADE,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  speed DOUBLE PRECISION DEFAULT 0,
  course DOUBLE PRECISION DEFAULT 0,
  altitude DOUBLE PRECISION DEFAULT 0,
  satellites INTEGER DEFAULT 0,
  gps_valid BOOLEAN DEFAULT TRUE,
  battery_level INTEGER,
  ignition BOOLEAN,
  raw_data TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Índices para consultas de histórico por dispositivo e período
CREATE INDEX IF NOT EXISTS idx_positions_device_time ON public.positions (device_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_positions_created_at ON public.positions (created_at DESC);

-- Tabela de status do dispositivo (última posição conhecida)
CREATE TABLE IF NOT EXISTS public.device_status (
  device_id UUID PRIMARY KEY REFERENCES public.devices(id) ON DELETE CASCADE,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  speed DOUBLE PRECISION DEFAULT 0,
  course DOUBLE PRECISION DEFAULT 0,
  is_online BOOLEAN DEFAULT FALSE,
  last_update TIMESTAMPTZ,
  battery_level INTEGER,
  ignition BOOLEAN,
  total_distance DOUBLE PRECISION DEFAULT 0
);

-- Tabela de cercas virtuais (geofences)
CREATE TABLE IF NOT EXISTS public.geofences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'circle' CHECK (type IN ('circle', 'polygon')),
  center_lat DOUBLE PRECISION,
  center_lng DOUBLE PRECISION,
  radius DOUBLE PRECISION,
  polygon_points JSONB,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Tabela de vinculação dispositivo <-> cerca virtual
CREATE TABLE IF NOT EXISTS public.device_geofences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id UUID REFERENCES public.devices(id) ON DELETE CASCADE,
  geofence_id UUID REFERENCES public.geofences(id) ON DELETE CASCADE,
  alert_on_enter BOOLEAN DEFAULT TRUE,
  alert_on_exit BOOLEAN DEFAULT TRUE,
  UNIQUE(device_id, geofence_id)
);

-- Tabela de alertas
CREATE TABLE IF NOT EXISTS public.alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id UUID REFERENCES public.devices(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('overspeed', 'geofence_enter', 'geofence_exit', 'sos', 'low_battery', 'power_cut', 'offline')),
  message TEXT,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  speed DOUBLE PRECISION,
  is_read BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_alerts_device_time ON public.alerts (device_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_alerts_unread ON public.alerts (is_read, created_at DESC);

-- Tabela de log de comandos enviados aos dispositivos
CREATE TABLE IF NOT EXISTS public.command_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id UUID REFERENCES public.devices(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  command TEXT NOT NULL,
  command_type TEXT NOT NULL CHECK (command_type IN ('block', 'unblock', 'custom')),
  sent_via TEXT DEFAULT 'tcp' CHECK (sent_via IN ('tcp', 'sms')),
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'delivered', 'failed')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_command_logs_device ON public.command_logs (device_id, created_at DESC);

-- ============================================
-- Habilitar RLS (Row Level Security)
-- ============================================
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.device_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.geofences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.device_geofences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.command_logs ENABLE ROW LEVEL SECURITY;

-- ============================================
-- Políticas RLS - Usuários veem apenas seus dados
-- O backend usa service_role que ignora RLS nativamente
-- ============================================
DO $$
BEGIN
  -- users: cada usuário vê apenas seu próprio registro
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Users see own data' AND tablename = 'users') THEN
    EXECUTE 'CREATE POLICY "Users see own data" ON public.users FOR ALL TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id)';
  END IF;

  -- devices: cada usuário vê apenas seus dispositivos
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Users see own devices' AND tablename = 'devices') THEN
    EXECUTE 'CREATE POLICY "Users see own devices" ON public.devices FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())';
  END IF;

  -- positions: apenas posições dos seus dispositivos
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Users see own positions' AND tablename = 'positions') THEN
    EXECUTE 'CREATE POLICY "Users see own positions" ON public.positions FOR ALL TO authenticated USING (device_id IN (SELECT id FROM public.devices WHERE user_id = auth.uid()))';
  END IF;

  -- device_status: apenas status dos seus dispositivos
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Users see own status' AND tablename = 'device_status') THEN
    EXECUTE 'CREATE POLICY "Users see own status" ON public.device_status FOR ALL TO authenticated USING (device_id IN (SELECT id FROM public.devices WHERE user_id = auth.uid()))';
  END IF;

  -- geofences: cada usuário vê apenas suas cercas
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Users see own geofences' AND tablename = 'geofences') THEN
    EXECUTE 'CREATE POLICY "Users see own geofences" ON public.geofences FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())';
  END IF;

  -- device_geofences: apenas vinculações dos seus dispositivos
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Users see own device_geofences' AND tablename = 'device_geofences') THEN
    EXECUTE 'CREATE POLICY "Users see own device_geofences" ON public.device_geofences FOR ALL TO authenticated USING (device_id IN (SELECT id FROM public.devices WHERE user_id = auth.uid()))';
  END IF;

  -- alerts: apenas alertas dos seus dispositivos
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Users see own alerts' AND tablename = 'alerts') THEN
    EXECUTE 'CREATE POLICY "Users see own alerts" ON public.alerts FOR ALL TO authenticated USING (device_id IN (SELECT id FROM public.devices WHERE user_id = auth.uid()))';
  END IF;

  -- command_logs: apenas comandos dos seus dispositivos
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Users see own commands' AND tablename = 'command_logs') THEN
    EXECUTE 'CREATE POLICY "Users see own commands" ON public.command_logs FOR ALL TO authenticated USING (device_id IN (SELECT id FROM public.devices WHERE user_id = auth.uid()))';
  END IF;
END $$;

-- ============================================
-- Nota sobre service_role:
-- O backend Node.js usa SUPABASE_SERVICE_ROLE_KEY que tem
-- privilégio bypassrls no PostgreSQL. Não precisa de políticas
-- extras — ele já tem acesso total a todas as tabelas.
-- ============================================

-- Função para atualizar updated_at automaticamente
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS devices_updated_at ON public.devices;
CREATE TRIGGER devices_updated_at
  BEFORE UPDATE ON public.devices
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
