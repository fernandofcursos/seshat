# Design: Envio de credenciais iniciais após a carga de dados

**Data:** 2026-11-29
**Status:** Aguardando aprovação do responsável

## 1. Intenção

A importação cria usuários (professores, coordenadores, estudantes, responsáveis…) com código de acesso e `primeiro_acesso = true`, mas a senha provisória é descartada: só o hash bcrypt é gravado. Hoje não há como mandar as credenciais depois. O responsável quer enviar os e-mails iniciais **a qualquer tempo**, depois da carga, filtrando por perfil, sem guardar senha recuperável (LGPD, ISO 27001).

Calendário real: professores/coordenadores/equipes são carregados **antes** das aulas; estudantes e responsáveis **depois** do início, com o envio logo em seguida.

## 2. Objetivos, não-objetivos e anti-objetivos

**Objetivos**
- Nova tela "Enviar e-mails iniciais": filtro por perfil, lista com status, seleção e envio.
- Menu: **Manutenção → Carga de Dados → Importar dados** (abre `/importar`) **e Enviar e-mails iniciais**. O submenu "Importação" com 5 itens apontando para a mesma página some.
- Remetente de **todo** e-mail do sistema fixo: `Seshat <noreply@seshat.app.br>`. O responsável pediu inicialmente `noreplay.seshat.etsm@gmail.com`, mas o Resend não aceita remetente Gmail; o domínio `seshat.app.br` já está verificado no Resend (SPF, DKIM, envio habilitado em 29/11/2026), então o remetente passou para ele (decisão do responsável).
- Trilha de auditoria de cada envio (quem, quando, para quantos, resultado), sem senha.

**Não-objetivos**
- Alterar como as importações criam usuários (continuam gravando hash aleatório desconhecido).
- E-mail em massa genérico, avisos ou newsletters.
- Enviar para e-mail fictício (`@sem-email.invalid`, ver design de 2026-11-29 "importação sem e-mail").

**Anti-objetivos (falha mesmo que "funcione")**
- Qualquer senha em texto, cifrada ou recuperável, em banco, log, auditoria ou resposta de API.
- Sobrescrever a senha de quem já definiu a própria (`primeiro_acesso = false`).

## 3. Abordagens consideradas

| # | Abordagem | Trade-off |
|---|---|---|
| A | Guardar a senha cifrada (AES-256-GCM) por 7 dias, apagar ao enviar/expirar | Mantém segredo decifrável por 7 dias; exige rotina de expiração e ainda precisa de "regerar" depois do prazo |
| B | Colunas novas em `usuarios` | Mistura segredo com cadastro; descartada |
| **C** | **Não guardar senha; gerar senha nova no instante do envio** | Nada recuperável no banco; funciona a qualquer tempo; reenviar invalida o e-mail anterior |

**Escolhida: C** (decisão do responsável). A janela de 7 dias deixa de existir: não há o que expirar.

## 4. Situação atual

- `usuarios`: `senha_hash`, `codigo_acesso` (único), `primeiro_acesso`, `email_encrypted/hash`, `tentativas_login_falhas`, `bloqueado_ate`. Perfis em `usuarios_roles`.
- `mailer.ts`: `enviarEmailBoasVindas(para, codigo, senha, nome)` já existe (usado em usuarios, matrículas, admin-escolas). Remetente vem de `SMTP_FROM`/`RESEND_FROM`; prioridade Resend > SMTP > captura local (que **loga o conteúdo** do e-mail).
- `routes/usuarios.ts` `POST /:id/resetar-senha` já gera senha (`randomBytes(8)` + bcrypt 12) e envia boas-vindas: é o modelo a reaproveitar.
- Permissão `import:execute` controla o menu e as rotas de importação; auditoria via `registrarAuditoria`; multi-tenant por `requireTenant`/`escola_id`.
- Menu em `use-nav-groups.tsx` (~linha 275); rota `/importar` em `App.tsx`.

## 5. Design

### 5.1 Quem aparece na fila
Usuários da escola (tenant) com `primeiro_acesso = true`, `deletado_em` nulo e e-mail **não fictício**. Não exige nova coluna: o próprio estado `primeiro_acesso` define "pendente". Vale também para quem já foi importado antes desta funcionalidade.

### 5.2 Registro de envios (única tabela nova)
`envios_credenciais_iniciais`: `id`, `escola_id`, `usuario_id`, `enviado_por` (usuário admin), `status` (`enviado` | `falhou`), `erro_codigo` (curto, sem dado pessoal), `criado_em`. **Nenhuma senha, nenhum e-mail.** Status exibido por usuário = último registro (ou "Nunca enviado"). Usuários criados por outros caminhos que já receberam e-mail aparecem como "Nunca enviado" (limitação aceita).
Migração em `scripts/migrate-envio-credenciais-iniciais.sql`, com RLS por `escola_id` como as demais.

### 5.3 API (`routes/credenciais-iniciais.ts`)
- `GET /api/credenciais-iniciais?perfil=&status=&busca=&pagina=` → lista paginada: nome, perfil(is), e-mail mascarado (`f***@dominio`), código de acesso, status, data do último envio. **Nunca retorna senha.**
- `POST /api/credenciais-iniciais/enviar` `{ usuarioIds: string[] }` (ou `{ perfil, somenteNaoEnviados }` para "todos do filtro"; o servidor resolve a lista). Para cada usuário, em transação: `UPDATE usuarios SET senha_hash = <bcrypt 12 da senha nova>, primeiro_acesso = true, tentativas_login_falhas = 0, bloqueado_ate = NULL WHERE id = ? AND primeiro_acesso = true` (se 0 linhas, pula: já definiu senha própria); depois envia `enviarEmailBoasVindas`; se o envio falhar, grava `falhou` (a senha nova ficou inútil e o usuário continua pendente).
- Resposta: contagens (`enviados`, `falhas`, `ignorados`) e lista de falhas por usuário, sem dados sensíveis.
- Permissão nova `credenciais:enviar`, concedida aos mesmos papéis que têm `import:execute`; `requireTenant`.
- Auditoria: uma entrada por chamada (usuário, filtro, totais) + registro por usuário na tabela do §5.2.
- Limite por chamada (500 usuários) e envio sequencial com pausa curta, para respeitar a taxa da API do Resend. A tela mostra o que sobrou e permite continuar depois; como a fila é derivada de `primeiro_acesso`/status, continuar é só filtrar "Nunca enviado/falhou".

### 5.4 Tela (`/carga-dados/enviar-emails`)
Filtro de perfil (todos os papéis que existam na escola) + status + busca; tabela com checkbox, "selecionar todos do filtro", botão **Enviar e-mails (n)** com confirmação ("serão geradas senhas novas; e-mails anteriores deixam de valer"), resultado ao final com falhas. Ao concluir uma importação, `/importar` mostra um atalho para esta tela.

### 5.5 Menu
`Manutenção → Carga de Dados` (ícone `Upload`) com dois itens: **Importar dados** (`/importar`) e **Enviar e-mails iniciais** (`/carga-dados/enviar-emails`). Visível para `import:execute` ou `credenciais:enviar`.

### 5.6 Remetente fixo
`mailer.ts` define a constante `REMETENTE = "Seshat <noreply@seshat.app.br>"` usada em **todos** os envios (ignora `SMTP_FROM`/`RESEND_FROM`). Transporte principal: Resend (`RESEND_API_KEY` com permissão *Sending access* restrita ao domínio, só em variável de ambiente, nunca no repositório nem no chat). SMTP continua como reserva e a captura local como fallback de desenvolvimento; o remetente é o mesmo nos três. Recomendado (fora do código): registro DMARC `_dmarc.seshat.app.br` com `p=none`. Atualizar `seshat-mailer` e `env.dev`.

### 5.7 Segurança e LGPD
- Senha gerada por `crypto.randomBytes`, bcrypt custo 12, existe só em memória até o `sendMail`.
- O log do mailer registra só assunto e destinatário (verificado no código); o risco real é a prévia pública do Ethereal em desenvolvimento e o conteúdo devolvido em `EnvioInfo.conteudo`. `enviarEmailBoasVindas` devolve `void`, e o teste do mailer garante que a senha nunca aparece em `console`.
- Auditoria e logs registram apenas ids e totais; e-mail mascarado na tela.
- Finalidade e minimização: nenhum dado novo de pessoa é coletado; a tabela de envios guarda só ids/status (base: execução do vínculo escolar). Retenção da tabela: alinhada à política de auditoria existente.

### 5.8 Testes (TDD)
Rota: sem permissão → 403; outro tenant → não lista; usuário com `primeiro_acesso = false` é ignorado e a senha dele não muda; falha de envio vira `falhou` e mantém pendente; resposta e auditoria não contêm senha; filtro por perfil; e-mail fictício excluído. Mailer: remetente fixo `noreply@seshat.app.br` em Resend, SMTP e captura; a senha não aparece em `console` (Resend e SMTP). Front: item do menu e tela (filtro, seleção, confirmação).

## 6. Deixado ao implementador
Nomes exatos de colunas/arquivos, textos da tela, tamanho do lote e da pausa, paginação, paleta/ícones seguindo o padrão do menu atual.

## 7. Pendências para o responsável
- Criar a `RESEND_API_KEY` (Sending access, domínio `seshat.app.br`) e configurá-la no ambiente de produção.
- (Opcional) criar o registro DMARC no Cloudflare.
