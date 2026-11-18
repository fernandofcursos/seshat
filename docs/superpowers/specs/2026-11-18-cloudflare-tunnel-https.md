# Guia de Setup — Cloudflare Tunnel (HTTPS sem domínio)

**Objetivo:** expor o Seshat com HTTPS usando Cloudflare Tunnel, sem precisar de domínio próprio nem certificado TLS manual.

**Arquitetura:**
```
Usuário (HTTPS) → Cloudflare Edge → Tunnel (cloudflared na EC2) → nginx:80 → api-server:8080
```

**Benefícios:**
- HTTPS automático (certificado gerenciado pela Cloudflare)
- Sem precisar de domínio (URL gerada: `*.trycloudflare.com`)
- Sem abrir porta 443 no Security Group (tráfego via túnel)
- Cloudflare WAF + DDoS protection gratuitos

---

## Opção A — Quick Tunnel (PoC, sem conta)

Sem conta Cloudflare, URL temporária que muda a cada restart.

### Na EC2

```bash
# Instalar cloudflared
wget https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.rpm
sudo rpm -ivh cloudflared-linux-amd64.rpm

# Iniciar túnel apontando para o nginx local
cloudflared tunnel --url http://localhost:80
```

A URL aparece no terminal:
```
+--------------------------------------------------------------------------------------------+
|  Your quick Tunnel has been created! Visit it at (it may take some time to be reachable):  |
|  https://xxxx-xxxx-xxxx.trycloudflare.com                                                  |
+--------------------------------------------------------------------------------------------+
```

> **Limitação:** a URL muda toda vez que o cloudflared reinicia. Para URL fixa, use a Opção B.

---

## Opção B — Named Tunnel (recomendado para PoC estendido)

URL fixa, persiste entre reboots. Requer conta gratuita na Cloudflare.

### Pré-requisito: conta Cloudflare

1. Acesse https://dash.cloudflare.com/sign-up
2. Crie conta gratuita (e-mail + senha)
3. Não precisa adicionar domínio

### 2.1 Instalar cloudflared na EC2

```bash
wget https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.rpm
sudo rpm -ivh cloudflared-linux-amd64.rpm
cloudflared --version
```

### 2.2 Autenticar com a Cloudflare

```bash
cloudflared tunnel login
```

Abre uma URL no terminal — copie e abra no navegador. Faça login na Cloudflare e autorize.

> Se a EC2 não tem browser, copie a URL e abra no Mac. Após autorizar, o certificado é salvo em `~/.cloudflared/cert.pem`.

### 2.3 Criar o tunnel

```bash
cloudflared tunnel create seshat-poc
```

Retorna o ID do tunnel (ex: `a1b2c3d4-...`). Anote.

### 2.4 Criar arquivo de configuração

```bash
mkdir -p ~/.cloudflared
cat > ~/.cloudflared/config.yml << 'EOF'
tunnel: seshat-poc
credentials-file: /home/ec2-user/.cloudflared/<ID-DO-TUNNEL>.json

ingress:
  - service: http://localhost:80
EOF
```

Substitua `<ID-DO-TUNNEL>` pelo ID retornado no passo 2.3.

### 2.5 Criar rota DNS (gera URL `*.cfargotunnel.com`)

```bash
# Sem domínio próprio — usar trycloudflare com named tunnel
cloudflared tunnel route dns seshat-poc seshat-poc
```

> Se quiser usar domínio próprio no futuro:
> ```bash
> cloudflared tunnel route dns seshat-poc seshat.seu-dominio.com.br
> ```

### 2.6 Iniciar o tunnel

```bash
cloudflared tunnel run seshat-poc
```

### 2.7 Configurar como serviço systemd (inicia no boot)

```bash
sudo cloudflared service install
sudo systemctl enable cloudflared
sudo systemctl start cloudflared
sudo systemctl status cloudflared
```

---

## Parte 3 — Integração com docker-compose.aws.yml

O cloudflared roda **fora** do Docker, direto na EC2. Ele acessa o nginx via `http://localhost:80` (porta mapeada pelo docker-compose).

Nenhuma mudança no `docker-compose.aws.yml` é necessária.

**Verificar que o nginx está acessível:**
```bash
curl -s http://localhost/api/healthz
# Esperado: {"status":"ok"}
```

---

## Parte 4 — Ajustar FRONTEND_URL

Após obter a URL do tunnel, atualize o `.env.aws`:

```bash
nano ~/seshat/.env.aws
# Mudar: FRONTEND_URL=https://xxxx.trycloudflare.com
```

Reiniciar a API para aplicar:
```bash
cd ~/seshat
docker compose -f docker-compose.aws.yml --env-file .env.aws up -d
```

---

## Parte 5 — Security Group (opcional: fechar porta 80)

Com Cloudflare Tunnel, o tráfego não entra pela porta 80 pública — entra pelo túnel. Para maior segurança, remova a regra HTTP do Security Group da EC2:

```bash
aws ec2 revoke-security-group-ingress \
  --group-id sg-04547579e3717290c \
  --protocol tcp --port 80 \
  --cidr 0.0.0.0/0
```

> Mantenha a porta 22 (SSH) aberta para administração.

---

## Parte 6 — Migração para domínio próprio (quando sair do PoC)

1. Registrar domínio `.gov.br` ou `.edu.br`
2. Adicionar domínio no Cloudflare (plano gratuito)
3. Atualizar rota do tunnel:
   ```bash
   cloudflared tunnel route dns seshat-poc seshat.seu-dominio.gov.br
   ```
4. Atualizar `FRONTEND_URL` no `.env.aws`
5. Ativar HTTPS estrito no Cloudflare: **SSL/TLS → Overview → Full (strict)**

---

## Resumo de Comandos

| Ação | Comando |
|---|---|
| Iniciar quick tunnel | `cloudflared tunnel --url http://localhost:80` |
| Ver status do serviço | `sudo systemctl status cloudflared` |
| Ver logs do tunnel | `sudo journalctl -u cloudflared -f` |
| Parar tunnel | `sudo systemctl stop cloudflared` |
| Listar tunnels | `cloudflared tunnel list` |

---

## Troubleshooting

### Tunnel conecta mas site não abre
```bash
# Verificar se nginx está rodando
docker compose -f docker-compose.aws.yml ps
curl -s http://localhost/api/healthz
```

### Cloudflared não inicia como serviço
```bash
sudo journalctl -u cloudflared -n 50
# Verificar permissões do config.yml
ls -la ~/.cloudflared/
```

### URL mudou após restart (Quick Tunnel)
Usar Opção B (Named Tunnel) para URL fixa.

### Erro de CORS após trocar para URL do tunnel
Atualizar `FRONTEND_URL` no `.env.aws` e reiniciar o container da API.
