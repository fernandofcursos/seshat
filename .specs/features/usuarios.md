# Feature: Gestão de Usuários

> Athena aprovado | Status: implementado

## Objetivo

CRUD de usuários do sistema com suporte a roles, disciplinas, foto e credenciais temporárias.

## Endpoints

| Método | Rota | Permissão | Descrição |
|--------|------|-----------|-----------|
| `GET` | `/api/usuarios` | `usuarios:read` | Listar usuários |
| `POST` | `/api/usuarios` | `usuarios:manage` | Criar usuário |
| `GET` | `/api/usuarios/:id` | `usuarios:read` | Buscar usuário |
| `PATCH` | `/api/usuarios/:id` | `usuarios:manage` | Atualizar usuário |
| `DELETE` | `/api/usuarios/:id` | `usuarios:manage` | Excluir usuário |
| `GET` | `/api/usuarios/responsaveis?q=` | `usuarios:manage` | Buscar usuários com role `pai_responsavel` |
| `GET` | `/api/usuarios/:id/foto` | autenticado | Redirect para `/api/fotos/:id` (ou fallback inline) |
| `PUT` | `/api/usuarios/:id/foto` | `usuarios:manage` | Salvar foto na tabela `fotos` + atualiza FK |
| `GET` | `/api/fotos/:id` | autenticado | Endpoint canônico — descriptografa e serve com cache 24h |

## Regras de Negócio

### Criação (POST /api/usuarios)
- Campo obrigatório: `email`
- Campos opcionais: `nome`, `dataNascimento`, `roleIds[]`, `disciplinaOfertaIds[]`, `responsavelIds[]`
- E-mail armazenado criptografado (AES-256-CBC); indexado por hash SHA-256
- **E-mail duplicado → HTTP 400: "O e-mail informado já está cadastrado para outro usuário."**
- Senha e código de acesso gerados automaticamente (temporários)
- `primeiroAcesso: true` — usuário deve trocar a senha no primeiro login
- Quando role `estudante` está presente e `responsavelIds[]` não estiver vazio: insere vínculos em `responsaveis_estudantes` automaticamente (usando `ON CONFLICT DO NOTHING`)

### Busca de responsáveis (GET /api/usuarios/responsaveis)
- Retorna usuários com role `pai_responsavel`, ativos
- Parâmetro opcional `?q=` filtra por nome, código de acesso ou e-mail (case-insensitive)
- Resposta: `[{ id, nome, codigoAcesso, email }]`
- E-mail de boas-vindas enviado de forma assíncrona (não bloqueia a resposta)

### Atualização (PUT /api/usuarios/:id)
- Campos opcionais: `nome` (min 2 chars), `email` (formato válido), `dataNascimento` (formato `YYYY-MM-DD`, nullable), `primeiroAcesso` (boolean)
- Qualquer combinação pode ser enviada — apenas os campos presentes são alterados
- `dataNascimento: null` limpa a data de nascimento
- **Email atualizado:** criptografado (AES-256-CBC) + hash SHA-256 atualizado; verifica unicidade antes de salvar → HTTP 409 se já existe em outro usuário
- **Sincronização:** ao atualizar o email, `estudante_emails.tipo='proprio'` do estudante vinculado é automaticamente sincronizado
- **Retorna:** `{ id, nome, email, dataNascimento, primeiroAcesso }`

### Validação de roles
- Roles de estudante exigem `dataNascimento`
- Roles incompatíveis entre si retornam HTTP 422 com mensagem descritiva

### Exclusão (DELETE /api/usuarios/:id)
- **Auto-exclusão proibida:** o administrador não pode excluir o próprio usuário
  - Backend: retorna HTTP 400 `"Não é possível excluir o próprio usuário"` quando `req.params.id === req.usuarioId`
  - Frontend: botão de excluir (ícone lixeira) **não é renderizado** na linha do usuário logado — comparando `usuario.id` com `useGetMe().data.id`
- Exclusão bem-sucedida: soft delete — preenche `deletadoEm` na tabela `usuarios`

### dataNascimento — regras gerais
- Presente em `GET /api/usuarios` (lista) e `GET /api/usuarios/:id`
- Editável via `PUT /api/usuarios/:id` tanto na criação quanto na edição
- Obrigatório apenas para usuários com role `estudante`
- Exibido como idade calculada no card de listagem e no modal de edição

### Seleção de Disciplinas para Estudantes

Ao criar ou editar um usuário com role `estudante`, o painel exibe um **modal de seleção de disciplinas** com as seguintes regras:

| Regra | Detalhe |
|---|---|
| **Agrupamento** | Disciplinas exibidas agrupadas por **Curso** e depois por **Turno** |
| **Opção padrão** | **"Todas as disciplinas"** é o valor padrão — seleciona todas as disciplinas disponíveis do curso |
| **Seleção individual** | O usuário pode desmarcar "Todas" e selecionar disciplinas específicas via checkbox |
| **Toggle "Todas"** | Marcar "Todas as disciplinas" seleciona automaticamente todas do grupo Curso/Turno; desmarcar remove a seleção em bloco |
| **Persistência** | Disciplinas salvas via `disciplinaOfertaIds[]` no POST/PATCH ou via `PUT /api/usuario-disciplinas` (bulk) |

**Estrutura visual do modal:**

```
Modal: Selecionar Disciplinas

▸ Técnico em Informática
  ▸ Manhã
    [✓] Todas as disciplinas
    [✓] Programação Web
    [✓] Banco de Dados
  ▸ Tarde
    [ ] Redes de Computadores

▸ Técnico em Administração
  ▸ Noite
    [ ] Todas as disciplinas
    [ ] Contabilidade
```

> A opção "Todas as disciplinas" por grupo Curso/Turno é um atalho de seleção — não é uma entidade salva no banco; resulta em múltiplos registros em `usuario_disciplinas`, um por disciplina do grupo.

### Foto
- Armazenada criptografada (AES-256-CBC) em `bytea` no banco
- Tamanho máximo: ~3.7 MB (base64 ~5 MB)
- Hash de integridade SHA-256 verificado na leitura

## Erros e Códigos HTTP

| Situação | Status | Mensagem |
|----------|--------|---------|
| E-mail já cadastrado (POST) | 400 | "O e-mail informado já está cadastrado para outro usuário." |
| E-mail já cadastrado (PUT) | 409 | "Este e-mail já está cadastrado para outro usuário." |
| Role incompatível | 422 | mensagem descritiva da regra violada |
| Foto muito grande | 413 | "Foto muito grande. Máximo: ~3.7MB" |
| Usuário não encontrado | 404 | "Usuário não encontrado" |
| Excluir próprio usuário | 400 | "Não é possível excluir o próprio usuário" |

## Casos de Teste

- POST sem auth → 401
- POST sem permissão → 403
- POST com e-mail duplicado → 400 com mensagem amigável
- POST válido → 201 com `usuario` + `senhaGerada`
- POST com roleIds de estudante sem dataNascimento → 422
