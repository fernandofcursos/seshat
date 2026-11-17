# Guia de Setup AWS — PoC Escola Única (Free Tier)

**Objetivo:** hospedar o Seshat em uma EC2 t2.micro + RDS db.t3.micro dentro do free tier AWS (12 meses gratuitos).

**Arquitetura:**
```
Internet → EC2 t2.micro (Docker: nginx + api-server) → RDS PostgreSQL db.t3.micro
                                   ↕
                          S3 (uploads, futuro)
```

**Pré-requisito:** cartão de crédito válido (AWS cobra $0 no free tier, mas exige cadastro).

---

## Parte 1 — Conta AWS

### 1.1 Criar conta
1. Acesse https://aws.amazon.com → **"Criar uma conta AWS"**
2. E-mail, senha, nome da conta (ex: `seshat-escola`)
3. Tipo de conta: **Pessoal**
4. Informe cartão de crédito (cobrança de $1 temporária para validação, estornada)
5. Verificação de identidade: telefone com código SMS
6. Plano: **Gratuito (Basic Support)**

### 1.2 Configurar alerta de faturamento (OBRIGATÓRIO)
> Evita surpresas se ultrapassar o free tier por acidente.

1. Console AWS → canto superior direito → seu nome → **Billing and Cost Management**
2. **Budgets** → **Create budget**
3. Template: **Zero spend budget** → nome: `alerta-free-tier`
   - Envia e-mail quando qualquer cobrança aparecer ($0.01)
4. Também em **Billing → Preferences**: marcar **"Receive Free Tier Usage Alerts"** com seu e-mail

### 1.3 Selecionar região
- Console AWS → canto superior direito → selecionar **`sa-east-1` (South America — São Paulo)**
- **Manter esta região em todos os passos abaixo**

---

## Parte 2 — Rede (VPC + Security Groups)

A AWS cria uma VPC padrão em cada região. Para o PoC, **use a VPC padrão** (não precisa criar uma nova).

### 2.1 Security Group para EC2
1. Console → **EC2** → menu esquerdo **Security Groups** → **Create security group**
2. Nome: `seshat-ec2-sg` | VPC: a padrão
3. **Inbound rules** (clique em "Add rule" para cada):

| Type | Protocol | Port | Source | Descrição |
|---|---|---|---|---|
| SSH | TCP | 22 | My IP | Acesso SSH só do seu IP |
| HTTP | TCP | 80 | 0.0.0.0/0 | Acesso web |
| HTTPS | TCP | 443 | 0.0.0.0/0 | TLS (futuro) |

4. **Outbound**: manter "All traffic" (padrão)
5. **Create security group**

### 2.2 Security Group para RDS
1. **Create security group**
2. Nome: `seshat-rds-sg` | VPC: a padrão
3. **Inbound rules**:

| Type | Protocol | Port | Source | Descrição |
|---|---|---|---|---|
| PostgreSQL | TCP | 5432 | seshat-ec2-sg | Só a EC2 acessa o banco |

> **Importante:** em "Source", selecione "Custom" e digite o ID do `seshat-ec2-sg` (começa com `sg-`). Nunca abra a porta 5432 para `0.0.0.0/0`.

4. **Create security group**

---

## Parte 3 — RDS PostgreSQL

### 3.1 Criar instância
1. Console → **RDS** → **Create database**
2. **Standard create**
3. Engine: **PostgreSQL** | Version: **PostgreSQL 15** (ou 16 se disponível)
4. Templates: **Free tier** ← selecionar isto — restringe às opções gratuitas
5. Configurações:
   - DB instance identifier: `seshat-prod`
   - Master username: `seshat`
   - Master password: **gerar senha forte** (anote — usará no DATABASE_URL)
6. Instance configuration: `db.t3.micro` (já selecionado pelo Free tier)
7. Storage: **20 GB gp2** (máximo do free tier)
8. Connectivity:
   - VPC: a padrão
   - **Public access: No** (banco privado — acesso só pela EC2)
   - VPC security group: **seshat-rds-sg** (remover o "default")
   - Availability zone: qualquer uma (ex: `sa-east-1a`)
9. Additional configuration:
   - Initial database name: `seshat`
   - Automated backups: **Enable** | Retention: 7 dias
   - Encryption: **Enable** (padrão no free tier)
10. **Create database** — aguardar ~5 minutos até status "Available"

### 3.2 Anotar o endpoint
- RDS → sua instância → aba **Connectivity & security**
- Copiar **Endpoint** (algo como `seshat-prod.xxxxxxx.sa-east-1.rds.amazonaws.com`)
- **DATABASE_URL** será: `postgres://seshat:<senha>@<endpoint>:5432/seshat`

---

## Parte 4 — EC2

### 4.1 Criar par de chaves SSH
1. Console → **EC2** → **Key Pairs** → **Create key pair**
2. Nome: `seshat-key` | Type: RSA | Format: `.pem`
3. **Create key pair** → arquivo `.pem` baixado automaticamente
4. Mover para local seguro e restringir permissões:
   ```bash
   mv ~/Downloads/seshat-key.pem ~/.ssh/
   chmod 400 ~/.ssh/seshat-key.pem
   ```

### 4.2 Criar instância EC2
1. Console → **EC2** → **Launch instances**
2. Nome: `seshat-prod`
3. AMI: **Amazon Linux 2023** (primeira opção, marcada "Free tier eligible")
4. Instance type: **t2.micro** (marcado "Free tier eligible")
5. Key pair: `seshat-key`
6. Network settings → **Edit**:
   - VPC: a padrão
   - Subnet: qualquer (ex: `sa-east-1a`)
   - Auto-assign public IP: **Enable**
   - Security group: selecionar **existente** → `seshat-ec2-sg`
7. Storage: **8 GB gp3** (padrão, free tier cobre 30 GB)
8. **Launch instance** — aguardar ~1 minuto até status "Running"

### 4.3 Anotar IP público
- EC2 → sua instância → **Public IPv4 address** (ex: `54.207.xxx.xxx`)
- Este IP muda ao reiniciar a instância. Para o PoC isso é aceitável.
  (Para fixar: alocar um Elastic IP — gratuito enquanto associado a uma instância rodando)

---

## Parte 5 — Configurar EC2

### 5.1 Conectar via SSH
```bash
ssh -i ~/.ssh/seshat-key.pem ec2-user@<IP-público>
```

### 5.2 Instalar Docker
```bash
# Atualizar pacotes
sudo dnf update -y

# Instalar Docker
sudo dnf install -y docker

# Iniciar e habilitar no boot
sudo systemctl start docker
sudo systemctl enable docker

# Adicionar usuário ao grupo docker (sem sudo)
sudo usermod -aG docker ec2-user

# Reconectar para aplicar grupo
exit
ssh -i ~/.ssh/seshat-key.pem ec2-user@<IP-público>

# Verificar
docker --version
```

### 5.3 Instalar Docker Compose e Git
```bash
# Docker Compose plugin (v2)
sudo dnf install -y docker-compose-plugin

# Git
sudo dnf install -y git

# Verificar
docker compose version
git --version
```

### 5.4 Configurar swap (importante no t2.micro — 1 GB RAM)
> O build Docker consome pico de ~800 MB. Swap evita OOM killer.

```bash
sudo dd if=/dev/zero of=/swapfile bs=128M count=16   # 2 GB swap
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile swap swap defaults 0 0' | sudo tee -a /etc/fstab
free -h   # confirmar swap ativo
```

---

## Parte 6 — Deploy do Seshat

### 6.1 Clonar o repositório
```bash
cd ~
git clone https://github.com/fernandofcursos/carometro.git seshat
cd seshat
```

### 6.2 Criar arquivo de variáveis de ambiente
```bash
cp .env.example .env.aws
nano .env.aws
```

Preencher com os valores reais (usar o endpoint do RDS anotado no Parte 3):

```bash
# Banco (RDS)
DATABASE_URL=postgres://seshat:<senha-rds>@<endpoint-rds>:5432/seshat

# Segredos — gerar valores aleatórios:
# openssl rand -base64 48   (para SESSION_SECRET — >= 64 chars)
# openssl rand -base64 32   (para ENCRYPTION_KEY — >= 32 chars)
SESSION_SECRET=<string-aleatoria-64-chars>
ENCRYPTION_KEY=<string-aleatoria-32-chars>

# URL pública da aplicação (IP da EC2, sem barra final)
FRONTEND_URL=http://<IP-público-da-EC2>

NODE_ENV=production

# E-mail (opcional para PoC — sistema funciona sem)
# SMTP_HOST=
# SMTP_PORT=
# SMTP_USER=
# SMTP_PASS=
# SMTP_FROM=
```

> **Gerar segredos:**
> ```bash
> openssl rand -base64 48   # SESSION_SECRET
> openssl rand -base64 32   # ENCRYPTION_KEY
> ```

### 6.3 Executar migrações do banco
> As migrações criam todas as tabelas no RDS antes de subir a aplicação.

```bash
# Instalar Node.js e pnpm apenas para rodar as migrações
curl -fsSL https://rpm.nodesource.com/setup_20.x | sudo bash -
sudo dnf install -y nodejs
npm install -g pnpm@10

# Instalar dependências do workspace
pnpm install --frozen-lockfile

# Exportar DATABASE_URL para o ambiente atual
export $(grep DATABASE_URL .env.aws)

# Aplicar schema (Drizzle push)
pnpm --filter @workspace/db run db:push

# Criar usuário admin inicial
pnpm --filter @workspace/api-server run seed-admin
```

> O seed-admin pedirá e-mail e senha do primeiro administrador.

### 6.4 Subir os containers
```bash
docker compose -f docker-compose.aws.yml --env-file .env.aws up -d --build
```

> O build leva ~3-5 minutos na primeira vez (compilação TypeScript + React).

### 6.5 Verificar funcionamento
```bash
# Status dos containers
docker compose -f docker-compose.aws.yml ps

# Logs em tempo real
docker compose -f docker-compose.aws.yml logs -f

# Testar API
curl http://localhost/api/healthz
# Esperado: {"status":"ok"}
```

Acesse no navegador: `http://<IP-público-da-EC2>`

---

## Parte 7 — Operações do dia a dia

### Atualizar o sistema após novo commit
```bash
cd ~/seshat
git pull origin main

# Rebuild e restart
docker compose -f docker-compose.aws.yml --env-file .env.aws up -d --build
```

### Ver logs
```bash
docker compose -f docker-compose.aws.yml logs -f api-server
docker compose -f docker-compose.aws.yml logs -f frontend
```

### Parar o sistema
```bash
docker compose -f docker-compose.aws.yml down
```

### Backup manual do banco (RDS faz automático, mas para exportar)
```bash
export $(grep DATABASE_URL .env.aws)
pg_dump "$DATABASE_URL" > backup-$(date +%Y%m%d).sql
```

---

## Parte 8 — Custos estimados

| Serviço | Free Tier | Após 12 meses |
|---|---|---|
| EC2 t2.micro | 750 h/mês grátis | ~$8/mês |
| RDS db.t3.micro | 750 h/mês + 20 GB grátis | ~$15/mês |
| S3 | 5 GB grátis | < $1/mês |
| Transfer out | 1 GB/mês grátis | $0.09/GB |
| **Total PoC** | **$0/mês** | **~$24/mês** |

> Se após 12 meses o sistema ainda for PoC, pode-se parar a instância RDS quando não usar (cobra só armazenamento) e religar quando necessário.

---

## Troubleshooting

### Container não sobe — erro de memória
```bash
# Verificar uso de memória
free -h
# Verificar swap
swapon --show
# Se swap não estiver ativo, repetir Parte 5.4
```

### API retorna erro 500 — variável de ambiente
```bash
# Ver logs do api-server
docker compose -f docker-compose.aws.yml logs api-server | tail -50
# Verificar se .env.aws tem SESSION_SECRET >= 64 chars
wc -c <<< "$SESSION_SECRET"
```

### Não consegue conectar ao RDS
```bash
# Testar conexão direta
psql "$DATABASE_URL" -c "SELECT 1"
# Se falhar: verificar Security Group seshat-rds-sg — source deve ser seshat-ec2-sg
# Verificar se o endpoint RDS está correto no .env.aws
```

### IP da EC2 mudou após reboot
- Alocar Elastic IP: EC2 → **Elastic IPs** → **Allocate** → **Associate** com a instância
- Elastic IP é gratuito enquanto associado a uma instância rodando

---

## Próximos passos (quando sair do PoC)

1. **Domínio**: registrar `.gov.br` ou `.edu.br` → apontar para o IP da EC2
2. **TLS**: `certbot --nginx -d seu-dominio.gov.br` (Let's Encrypt gratuito)
3. **Trocar nginx.prod.conf por nginx.conf** (já existe no repo com TLS configurado)
4. **Elastic IP**: fixar o IP público para não mudar em reboots
5. **Multi-AZ RDS**: ativar para alta disponibilidade (custa ~2× o free tier)
