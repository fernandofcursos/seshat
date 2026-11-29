# Design: Professores e coordenadores sem e-mail na importação

**Data:** 2026-11-29
**Status:** Aguardando aprovação do responsável

## 1. Intenção

Na importação de professores (`lib/importar-professores-seshat`), quem vem sem e-mail (ex.: `{"chave": "nome:FERNANDO JOSE CORREA DA FONSECA", "email": null, "perfis": ["coordenador"], "cursos": ["TDS"]}`) é gravado só como servidor: não vira usuário, não recebe o papel, a coordenação do curso não é ligada e o relatório não avisa. Essas pessoas precisam entrar no sistema e ficar registradas para que o e-mail seja corrigido depois.

## 2. Objetivos, não-objetivos e anti-objetivos

**Objetivos**
- Servidor sem e-mail vira usuário com seus papéis e, se coordenador, com os cursos coordenados.
- Esse usuário entra **só pelo código de acesso**.
- Fica registrado como "e-mail pendente" para correção posterior (pelo administrador em Usuários ou pela própria pessoa em Meu Perfil).
- O relatório da importação lista quem entrou sem e-mail.
- Corrigir os dois defeitos vizinhos encontrados na revisão (ver §5.5).

**Não-objetivos**
- Mudar o banco (decisão do responsável).
- Mudar o login por código de acesso, que já existe.

**Anti-objetivos**
- Enviar qualquer e-mail para um endereço fictício.
- Permitir login digitando o e-mail fictício.
- Mostrar o e-mail fictício como se fosse real.

## 3. Abordagens consideradas

| # | Abordagem | Prós | Contras |
|---|---|---|---|
| 1 | E-mail opcional no banco (`NOT NULL` removido) | Dado honesto | Muda o banco; mexe em ~16 arquivos que leem o e-mail |
| **2** | **E-mail fictício reconhecível, com regras de bloqueio** | **Banco intacto; mudança concentrada** | Todo ponto que envia e-mail ou aceita login por e-mail precisa respeitar a regra |

**Escolhida: 2**, por decisão do responsável, com as regras de não enviar e-mail nem aceitar login por ele.

## 4. Situação atual

- `usuarios.email_encrypted` e `email_hash` são `NOT NULL` e `email_hash` é único.
- `gravarServidor` (`importar.ts` ~linha 282) só cria/liga usuário, dá papéis e liga coordenação quando `s.email` existe.
- Login (`routes/auth.ts` ~linha 86) aceita e-mail ou código de acesso.
- `mailer.ts` concentra o envio na função interna `enviar()`.
- Administrador: `POST /api/usuarios/:id/resetar-senha` gera e mostra senha provisória (e tenta enviá-la por e-mail).
- Usuário: Meu Perfil permite alterar o próprio e-mail.

## 5. Design

### 5.1 E-mail fictício
- Novo módulo `lib/email-ficticio.ts` (API), fonte única da regra:
  - `gerarEmailFicticio(): string` → `pendente.<16 hex aleatórios>@sem-email.invalid` (domínio `.invalid` é reservado e nunca entrega).
  - `ehEmailFicticio(email: string | null | undefined): boolean` → termina em `@sem-email.invalid` (sem diferenciar maiúsculas).
- O front recebe do backend um campo derivado `emailPendente: boolean` (em vez de reconhecer o domínio sozinho) e mostra "E-mail pendente" no lugar do endereço.

### 5.2 Regras
- **Envio:** `enviar()` no `mailer.ts` não envia para destinatário fictício (descarta esse endereço; se não sobrar nenhum, retorna sem enviar e registra no log, sem erro).
- **Login:** se o identificador digitado for um e-mail fictício, o login falha com a mesma mensagem genérica de credenciais inválidas.
- **Recuperação de senha:** pedido com e-mail fictício responde a mesma mensagem genérica de sempre e não envia nada.
- **Resetar senha (administrador):** gera e mostra a senha provisória normalmente; não tenta enviar e-mail quando o do usuário é fictício; a tela diz "Usuário sem e-mail: entregue o código de acesso e esta senha pessoalmente".
- **Correção:** ao salvar um e-mail real (Usuários ou Meu Perfil), o fictício é simplesmente substituído — regra de unicidade normal.

### 5.3 Importação
- Servidor sem e-mail → `criarUsuario` com e-mail fictício, papéis dos perfis e, para coordenador, `coordenador_cursos` dos `cursos`. O servidor continua com e-mail nulo na tabela `servidores` (já permitido) e passa a ter `usuario_id`.
- Aviso no relatório: `Servidor "<nome>": sem e-mail; usuário criado com e-mail pendente (entra pelo código de acesso)`. Contador novo `usuarios.semEmail`.
- Reimportação com e-mail real (união `nome:` → `email:` já existente): se o usuário ligado tem e-mail fictício, troca pelo real (se o real estiver em uso por outro usuário, mantém o fictício e avisa).

### 5.4 Registro para correção (tela Usuários)
- Etiqueta "E-mail pendente" no lugar do e-mail.
- Filtro "Só e-mail pendente" (`GET /api/usuarios?emailPendente=true`): a API identifica os pendentes decriptando os e-mails do escopo (sem mudar o banco), depois pagina como hoje.
- O painel do administrador não muda.

### 5.5 Defeitos vizinhos (mesma revisão)
- **Linha sem e-mail para quem já foi importado com e-mail:** antes de criar cadastro novo, procurar servidor com o mesmo `nome_hash` que tenha e-mail; havendo exatamente um e sem homônimo no arquivo, reutilizá-lo (avisando que o e-mail veio vazio).
- **Papéis de usuário existente:** a concessão de papéis sai do bloco condicionado ao e-mail e usa `usuarioId` sempre que existir.

## 6. Restrições
- Sem mudança de banco, sem dependência nova.
- Testes (vitest) para cada regra: geração/reconhecimento, envio bloqueado, login bloqueado, recuperação silenciosa, reset sem envio, importação (cria usuário + papel + coordenação + aviso), troca do fictício pelo real, filtro e etiqueta na tela, e os dois defeitos vizinhos.
- Typecheck sem erros novos; builds OK.

## 7. Deixado para o builder
- Texto exato das mensagens de tela além dos citados.
- Como expor `emailPendente` nas respostas que já devolvem o e-mail (`/auth/me`, `/usuarios`, Meu Perfil) sem quebrar o contrato existente.
