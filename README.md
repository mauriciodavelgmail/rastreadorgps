# 🛰️ Rastreador GPS - Plataforma de Rastreamento Veicular

Plataforma web completa para rastreamento veicular em tempo real, compatível com rastreadores **GT06/GT06N** (protocolo Concox).

## Funcionalidades

### Administrador
- **Gerenciamento de clientes**: criar, editar, desativar, redefinir senha
- **Gerenciamento de veículos**: cadastrar rastreadores e vincular a clientes
- **Visão completa** de todos os dispositivos e clientes

### Cliente
- **Monitoramento em tempo real** no mapa (OpenStreetMap/Leaflet)
- **Histórico de rotas** com reprodução (playback) animada
- **Cercas virtuais (Geofences)** — desenho no mapa (polígono, retângulo, círculo) com vinculação a veículos
- **Bloqueio/Desbloqueio** do veículo via TCP ou SMS
- **Alertas**: SOS, excesso de velocidade, entrada/saída de cerca, bateria baixa
- **Relatórios**: distância percorrida, velocidade máxima/média, alertas
- **Edição de dados do veículo**: nome e categoria (dados sensíveis gerenciados pelo admin)
- **Design responsivo** (funciona em celular e desktop)

### Técnico
- **Rastreamento via protocolo GT06** (servidor TCP integrado)
- **Autenticação JWT** com papéis (admin/client)
- **WebSocket** para atualizações em tempo real sem refresh
- **Envio de comandos** ao rastreador via TCP (quando online) ou SMS

## Pré-requisitos

- **Node.js** 18+
- Conta no **[Supabase](https://supabase.com)** (gratuito)
- **VPS/Servidor** com IP fixo (para o rastreador enviar dados)

## Instalação

### 1. Clonar e instalar dependências

```bash
npm install
```

### 2. Configurar Supabase

1. Crie um projeto em [supabase.com](https://supabase.com)
2. Vá em **SQL Editor** e execute o conteúdo de `database/schema.sql`
3. Copie as chaves do projeto (Settings → API)

### 3. Configurar variáveis de ambiente

```bash
cp .env.example .env
```

Edite o `.env` com suas credenciais do Supabase:

```
SUPABASE_URL=https://seu-projeto.supabase.co
SUPABASE_ANON_KEY=sua_anon_key
SUPABASE_SERVICE_ROLE_KEY=sua_service_role_key
JWT_SECRET=uma_chave_secreta_forte_aqui
```

### 4. Iniciar o servidor

```bash
# Desenvolvimento (com auto-reload)
npm run dev

# Produção
npm start
```

O servidor iniciará:
- **API/Frontend**: http://localhost:3000
- **TCP Server**: porta 7700 (para os rastreadores)
- **WebSocket**: ws://localhost:3000/ws

### 5. Criar conta de administrador

No primeiro acesso, a tela de setup será exibida automaticamente.
Crie a conta de administrador com nome, email e senha.

Após a criação, acesse o painel Admin para:
1. Cadastrar clientes
2. Cadastrar veículos e vinculá-los aos clientes

### 6. Configurar o rastreador GT06

Envie um SMS para o chip do rastreador:

```
SERVER,0,SEU_IP_PUBLICO,7700,0#
```

Exemplo:
```
SERVER,0,189.50.123.45,7700,0#
```

## Portas necessárias (Firewall)

| Porta | Protocolo | Uso |
|-------|-----------|-----|
| 3000  | TCP/HTTP  | API + Frontend |
| 7700  | TCP       | Rastreadores GT06 |

## Estrutura do Projeto

```
rastreador/
├── database/
│   └── schema.sql          # Schema do banco (Supabase)
├── public/                  # Frontend estático
│   ├── index.html
│   ├── css/style.css
│   └── js/
│       ├── api.js           # Client HTTP
│       ├── app.js           # Inicialização + controle de papéis
│       ├── admin.js         # Painel administrativo
│       ├── map.js           # Leaflet map
│       ├── devices.js       # Veículos (cliente) + bloqueio
│       ├── playback.js      # Reprodução de rotas
│       ├── alerts.js        # Sistema de alertas
│       ├── geofences.js     # Cercas virtuais (desenho no mapa)
│       └── reports.js       # Relatórios
├── src/
│   ├── server.js            # Entry point
│   ├── config/supabase.js   # Conexão Supabase
│   ├── middleware/auth.js   # Autenticação JWT + middleware admin
│   ├── protocols/gt06.js    # Parser protocolo GT06
│   ├── tcp/tcp-server.js    # Servidor TCP + geofence check
│   ├── ws/ws-server.js      # Servidor WebSocket
│   └── routes/
│       ├── auth.js          # Login + setup admin
│       ├── admin.js         # CRUD usuários/veículos (admin)
│       ├── devices.js       # Veículos (cliente) + comandos
│       ├── positions.js
│       ├── alerts.js
│       ├── geofences.js
│       └── reports.js
├── .env.example
├── package.json
└── README.md
```

## Deploy em Produção

### Usando PM2

```bash
npm install -g pm2
pm2 start src/server.js --name rastreador
pm2 save
pm2 startup
```

### Nginx como proxy reverso

```nginx
server {
    listen 80;
    server_name seudominio.com;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
```

## Compatibilidade

| Dispositivo | Protocolo | Status |
|------------|-----------|--------|
| GT06       | Concox    | ✅ Completo |
| GT06N      | Concox    | ✅ Completo |

## Licença

Uso pessoal.
