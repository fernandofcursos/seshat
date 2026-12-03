# Guia de importação de dados (passo a passo para iniciantes)

Este guia leva uma pessoa sem experiência técnica do **banco vazio** (recém-criado pelo
[roteiro de deploy](./deploy-producao.md)) até **alunos, professores e grade carregados** e os
**e-mails iniciais enviados**. Cada passo diz o que clicar, o que deve aparecer na tela e o que fazer se
algo der errado.

> **Tempo estimado:** 1 a 2 horas na primeira vez, sem contar o preparo dos arquivos.
> **Quem faz:** o administrador do sistema (a conta criada no passo 6 do roteiro de deploy).

## Índice

1. [Antes de começar](#1-antes-de-começar)
2. [Entenda o vocabulário](#2-entenda-o-vocabulário)
3. [Escolha o caminho: JSON ou CSV](#3-escolha-o-caminho-json-ou-csv)
4. [Como a tela de importação funciona](#4-como-a-tela-de-importação-funciona)
5. [Caminho A: JSON das automações (recomendado)](#5-caminho-a-json-das-automações-recomendado)
6. [Caminho B: CSV e planilha](#6-caminho-b-csv-e-planilha)
7. [Conferir o resultado](#7-conferir-o-resultado)
8. [Enviar os e-mails iniciais](#8-enviar-os-e-mails-iniciais)
9. [Problemas comuns](#9-problemas-comuns)
10. [Refazer, corrigir e voltar atrás](#10-refazer-corrigir-e-voltar-atrás)
11. [Checklist final](#11-checklist-final)
12. [Links úteis](#12-links-úteis)

---

## 1. Antes de começar

Marque cada item antes de importar qualquer coisa.

- [ ] **Entrei no sistema como administrador** em `https://seshat.app.br`. Só ele tem a permissão
      `import:execute`, que libera as importações.
- [ ] **O menu mostra** *Manutenção → Carga de Dados → Importar dados* e
      *Enviar e-mails iniciais*. Se não aparecer, você não está com o perfil certo.
- [ ] **A escola existe e está com as chaves geradas.** Veja a seção
      [Acessar a escola e criar o administrador da escola](#acessar-a-escola-e-criar-o-administrador-da-escola).
- [ ] **O e-mail funciona.** Abra *Administração → Diagnóstico de E-mail* (`/mailer-diagnostico`). O modo
      deve ser **Resend**, não "captura local". Em **"Enviar E-mail de Teste"**, digite o seu endereço e
      envie. Se o teste não chegar, **não envie os e-mails iniciais** (veja a
      [seção 9](#9-problemas-comuns)).
- [ ] **O backup diário está agendado** (seção "Backup diário" do
      [roteiro de deploy](./deploy-producao.md#backup-diário)).
- [ ] **Tenho os arquivos prontos** (veja a [seção 3](#3-escolha-o-caminho-json-ou-csv)), cada um com
      **menos de 10 MB**.
- [ ] **Uso um computador, não o celular**, com o Chrome, Edge ou Firefox atualizado.

### Faça um backup antes de cada importação

Na EC2, pelo Session Manager do console AWS
([como abrir](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager.html)):

```bash
cd ~/seshat && ./scripts/backup-db.sh
```

A resposta deve ser `backup ok: /home/ssm-user/backups/seshat-AAAAMMDD-HHMM.sql.gz (…K)`.
Esse arquivo é o seu "desfazer": veja a [seção 10](#10-refazer-corrigir-e-voltar-atrás).

---

### Acessar a escola e criar o administrador da escola

A escola **ETSM** já existe no banco (criada pela migração multi-tenant). A tela de escolas fica em
*Plataforma → Escolas* (`/admin/escolas`) e só aparece para quem tem o papel **`super_admin`**.
O administrador criado no deploy tem o papel `administrador`, que **não** mostra esse menu. Se o menu
*Plataforma* não aparece, a equipe técnica deve conceder o papel (**passo 7b** do
[roteiro de deploy](./deploy-producao.md)), e você precisa **sair e entrar de novo**.

Com o menu visível:

1. Abra *Plataforma → Escolas*. Aparece o cartão da escola (nome, sigla `ETSM`, plano) e uma faixa:
   **"Chaves JWT geradas"** (verde) ou **"Sem chaves JWT — login impossível"** (âmbar).
2. Se estiver âmbar, clique em **"Gerar Chaves JWT"** e espere a mensagem *"Chaves Ed25519 geradas com
   sucesso!"*. Se já estiver verde, **não** clique em "Rotacionar Chaves" sem necessidade.
3. Para criar o **administrador da escola**, clique em **"Criar Admin"**, informe o **e-mail** (e o nome) e
   confirme. A janela mostra o **código de acesso** e a **senha temporária uma única vez**
   ("Salve estas credenciais"): anote-os. O sistema também envia o e-mail de boas-vindas.
   Se o e-mail já pertencer a um usuário, a tela avisa que o papel foi atribuído ao usuário existente.
4. Cuidado com o botão **"Remover"**: ele apaga a escola **e todos os dados dela**. Não use.

O administrador criado no deploy já tem a permissão de importar, então a carga de dados pode ser feita
com ele mesmo; o "Criar Admin" serve para ter uma conta separada, do tipo `administrador_escola`
(papel criado pela migração `migrate-admin-escola.sql`).

---

## 2. Entenda o vocabulário

| Termo | O que é | Exemplo |
|---|---|---|
| **Curso** | O curso técnico oferecido | Técnico em Informática |
| **Turno** | Período do dia | Manhã, Tarde |
| **Turma** | Grupo de alunos de um curso, identificado por uma **sigla** | `INF1A` |
| **Disciplina** | Unidade curricular | Banco de Dados |
| **Oferta** | Disciplina + curso + turno (onde ela é dada) | Banco de Dados / Informática / Manhã |
| **Estudante** | Aluno matriculado, ligado a uma ou mais turmas | |
| **Responsável** | Pai, mãe ou responsável legal, ligado ao estudante | |
| **Servidor** | Pessoa da equipe (professor, coordenador etc.) | |
| **Grade** | Horários das aulas de cada professor, por turma | |
| **Código de acesso** | Identificador de login gerado para cada usuário | `RNPYL642` |
| **Primeiro acesso** | Estado de quem ainda não trocou a senha provisória | |

---

## 3. Escolha o caminho: JSON ou CSV

| | **Caminho A: JSON** | **Caminho B: CSV / planilha** |
|---|---|---|
| **Quando usar** | Você tem os arquivos gerados pelas automações do repositório `automacao_etsm` | Você monta os dados à mão |
| **Arquivos** | `importar_base_dados_alunos_seshat` (alunos) e `importar_professores_seshat` (professores e grade) | Um CSV por assunto, ou a planilha `.xlsx` de docentes |
| **Cursos, turnos e turmas** | **Criados sozinhos** a partir dos alunos | Você cadastra antes |
| **Esforço** | Baixo: 2 importações | Alto: até 5 importações |
| **Recomendado** | **Sim** | **Limitado hoje**: veja o aviso abaixo |

> **Aviso:** os importadores **JSON** são os caminhos verificados de ponta a ponta (alunos e professores).
> Os importadores **CSV** (Cursos, Disciplinas, Turmas, Professores) e a **planilha de docentes** são mais
> antigos: dependem de `migrate-escola-id-padrao.sql` (passo 7 do [roteiro de deploy](./deploy-producao.md)) para
> gravar o `escola_id` obrigatório e **não foram exercitados de ponta a ponta** neste banco. Prefira o JSON.

O Caminho A exige o **contrato versão 1** do JSON. Outra versão é recusada com a mensagem
"Versão do JSON não suportada (esperada: 1)".

**Ordem obrigatória nos dois caminhos:** primeiro os **alunos**, depois os **professores**. As turmas
vêm dos alunos, e a grade dos professores procura as turmas pela sigla.

---

## 4. Como a tela de importação funciona

Abra *Manutenção → Carga de Dados → Importar dados* (endereço `/importar`). A tela tem cinco **cartões**:
**Alunos** e **Professores** (em destaque), e **Cursos**, **Disciplinas** e **Turmas** (CSV).

Todos os cartões funcionam do mesmo jeito:

1. **Botão "Template"** (canto do cartão): baixa um CSV de exemplo com as colunas certas.
2. **Área "Arraste o arquivo aqui ou clique para escolher"**: solte o arquivo ou clique para escolher.
   **Um arquivo por vez.** Se soltar vários, o sistema usa o primeiro e avisa.
3. **Linha "Aceita: …"**: mostra os formatos do cartão. O formato é reconhecido pela **extensão**
   (`.json`, `.csv` ou `.xlsx`). Um arquivo de outro tipo dá a mensagem
   "Formato não aceito aqui. Este cartão aceita: …".
4. **Mensagem "✓ Reconhecido: formato — resumo"**: o arquivo foi lido. O resumo diz quantos alunos,
   turmas etc. foram encontrados. **Confira se os números parecem certos** antes de continuar.
   Se aparecer uma mensagem vermelha, o arquivo tem problema (veja a [seção 9](#9-problemas-comuns)).
5. **Botão "Importar"** (ou **"Analisar"** primeiro, na planilha de docentes: mostra uma prévia e depois
   você clica em "Importar"). Clique **uma vez** e espere. O botão mostra "Importando…".
6. **Resultado** abaixo do botão: contagens de criados e atualizados, uma lista de **erros** (se houver)
   e, nos JSON, um quadro de **cobertura** com o botão **"Copiar resumo"** (só números e motivos, sem
   nomes de pessoas). Guarde esse resumo.

Depois de importar, o botão fica desabilitado. Para importar outro arquivo no mesmo cartão, escolha o
arquivo de novo.

**Seguro por regra:** a importação **nunca apaga** dados. Valor vazio ou `null` **não sobrescreve** o que
já existe, e valores novos substituem os antigos. Reimportar o mesmo arquivo é seguro
(detalhes na [seção 10](#10-refazer-corrigir-e-voltar-atrás)).

---

## 5. Caminho A: JSON das automações (recomendado)

### Passo A1. Importar os alunos

**O que faz:** cria cursos, turnos e turmas que ainda não existem, os alunos e os contatos dos responsáveis.
Detalhes técnicos: [especificação](../.specs/features/import-base-alunos.md) e
[design](./superpowers/specs/2026-11-22-importar-base-alunos-json-design.md).

1. Faça o [backup](#faça-um-backup-antes-de-cada-importação).
2. Abra *Manutenção → Carga de Dados → Importar dados*.
3. No cartão **Alunos**, arraste o arquivo `.json` da base de alunos.
4. Confira a linha **"✓ Reconhecido: JSON do Banco Geral — …"** e os números (alunos e turmas).
5. Clique em **Importar** e espere. Com cerca de 1.900 alunos, um teste local levou 31 s; na EC2
   pequena pode levar bem mais (veja o aviso abaixo).
6. Leia o resultado: *Alunos: N criados, M atualizados · Responsáveis … · Turmas … · Cursos criados … ·
   Turnos criados …*
7. Clique em **Copiar resumo** e guarde o texto (um bloco de notas serve).

> **Aviso do tempo limite (erro 524):** o Cloudflare corta a resposta de pedidos que passam de cerca de
> 100 segundos ([explicação](https://developers.cloudflare.com/support/troubleshooting/cloudflare-errors/troubleshooting-cloudflare-5xx-errors/)).
> Se a tela mostrar erro ou ficar sem resposta, **a importação continua rodando no servidor**.
> **Não clique de novo.** Espere 3 a 5 minutos, faça a [conferência da seção 7](#7-conferir-o-resultado)
> e, se os números estiverem completos, está pronto. Se estiverem incompletos, importe o mesmo arquivo
> outra vez: é seguro.

**Regras que ajudam a entender o resultado:**

- Um aluno é identificado por uma chave do arquivo. Reimportar atualiza, não duplica.
- Aluno novo precisa de **pelo menos uma turma válida**; sem turma, ele aparece nos erros.
- Duas turmas com a mesma sigla (sem diferenciar maiúsculas) geram o erro **"sigla ambígua"**.
- O CPF é guardado cifrado, e as mensagens de erro citam só o **nome** do aluno.
- **Esta importação não cria usuários de login** (veja a nota da [seção 8](#8-enviar-os-e-mails-iniciais)).

### Passo A2. Importar os professores e a grade

**O que faz:** cria servidores, usuários de login (papéis `professor` e `coordenador`), disciplinas,
ofertas e a grade de horários. Detalhes: [especificação](../.specs/features/import-professores-seshat.md) e
[design](./superpowers/specs/2026-11-24-importar-professores-seshat-design.md).

**Pré-requisito:** o passo A1 já concluído, porque as turmas são procuradas pela sigla.

Para reimportar o semestre do zero, veja o [roteiro de limpeza e reimportação](../.specs/features/limpar-importacao-alunos.md) (faça o `pg_dump` antes).

1. Faça o [backup](#faça-um-backup-antes-de-cada-importação).
2. No cartão **Professores**, arraste o `.json` da grade.
3. Confira o **"✓ Reconhecido: JSON da grade — …"**.
4. Clique em **Importar**.
5. Leia o resultado: *Servidores … · Usuários: N criados, M ligados, K com e-mail pendente ·
   Disciplinas … · Ofertas criadas … · Coordenações ligadas …*
6. Clique em **Copiar resumo** e guarde.

**Atenção à grade:** para cada professor marcado com `grade_completa: true` no arquivo, a grade **daquele
ano e semestre é substituída** pela do arquivo (a única regra que "troca" dados em vez de acrescentar).
Professores marcados com `false` não mudam. Outros semestres nunca são tocados.

**Quem recebe usuário:** servidores com e-mail ganham um usuário (código de acesso e senha provisória
aleatória, com troca obrigatória no primeiro acesso). Quem não tem e-mail aparece como
**"com e-mail pendente"** e recebe um endereço fictício interno, que **não** entra na fila de envio.

---

## 6. Caminho B: CSV e planilha

> **Prefira o JSON.** Estes importadores dependem de `migrate-escola-id-padrao.sql` (sem ele, cada linha volta com
> `escola_id` obrigatório vazio) e não foram exercitados de ponta a ponta neste banco. Teste primeiro com um arquivo
> pequeno. O restante da seção descreve o funcionamento pretendido.

A ordem seria **Turnos → Cursos → Disciplinas → Turmas → Alunos → Professores**.

### Regras de ouro dos CSV

- Salve em **UTF-8** (no Excel: *Salvar como → CSV UTF-8*), para os acentos não quebrarem.
- **Não use vírgula dentro de um campo** (o leitor separa por vírgula). Troque por hífen ou ponto e vírgula.
- A primeira linha é o **cabeçalho**, com os nomes das colunas **exatamente** como no template.
- Baixe o **Template** de cada cartão e preencha por cima dele.
- Nomes de curso e turno devem ser **idênticos** aos já cadastrados (maiúsculas não importam, acentos sim).

### Passo B0. Cadastrar os turnos (à mão)

Os turnos **não** vêm prontos no banco novo e não têm importação por CSV.
Abra *Modulação → Turnos* (`/turnos`) e crie cada um (ex.: `Manhã`, `Tarde`). Os nomes aqui são os mesmos
que você vai usar nos CSV de disciplinas e turmas.

### Passo B1. Cursos

Cartão **Cursos**. Colunas: `sigla` (até 4 letras, vira maiúscula), `nome`, `descricao`, `turnoNome`
(só informativo) e `ativo` (`true` ou `false`).

```csv
sigla,nome,descricao,turnoNome,ativo
INFO,Técnico em Informática,Curso técnico de TI,Manhã,true
ADM,Técnico em Administração,Curso técnico de Administração,Tarde,true
```

Curso que já existe (mesmo nome) é ignorado, sem erro. Spec: [import-cursos](../.specs/features/import-cursos.md).

### Passo B2. Disciplinas

Cartão **Disciplinas**. Exige os cursos e os turnos já cadastrados. Cria a disciplina e a oferta.

```csv
nome,cursoNome,turnoNome,ativo
Programação Web,Técnico em Informática,Manhã,true
Banco de Dados,Técnico em Informática,Manhã,true
```

Erro típico: `curso "X" não encontrado` ou `turno "X" não encontrado`. Spec:
[import-disciplinas](../.specs/features/import-disciplinas.md).

### Passo B3. Turmas

Cartão **Turmas**. Para mais de um turno, separe por `|` (ex.: `Manhã|Tarde`).

```csv
sigla,descricao,cursoNome,turnoNomes,ano,semestre
INF1A,Informática 1º Ano A,Técnico em Informática,Manhã,2026,1
INF1B,Informática 1º Ano B,Técnico em Informática,Manhã|Tarde,2026,1
```

Spec: [import-turmas](../.specs/features/import-turmas.md).

### Passo B4. Alunos (CSV)

Cartão **Alunos**, com um arquivo `.csv`. A turma deve existir (pela sigla).

```csv
nome,registro,emailProprio,emailResponsavel,turmaSigla
João Silva,2024001,joao@escola.edu.br,responsavel@email.com,INF1A
```

Aluno com o mesmo `registro` é atualizado, sem duplicar, e a foto é preservada. Spec:
[import-estudantes](../.specs/features/import-estudantes.md).

### Passo B5. Professores (CSV ou planilha .xlsx)

Cartão **Professores**. Há duas opções:

- **CSV**: colunas `nome`, `email`, `disciplinaNome`, `cursoNome`, `turnoNome`. A oferta
  (disciplina + curso + turno) precisa existir. Spec: [import-professores](../.specs/features/import-professores.md).
- **Planilha `.xlsx`** de docentes (até 5 MB, várias abas): colunas `TURNO`, `TURMA`, `DISCIPLINA` e
  `EMAIL`. O sistema monta cursos, turmas, disciplinas e professores a partir dela, mostra uma
  **prévia** ao clicar em **Analisar** e só grava quando você clicar em **Importar**. Spec:
  [import-planilha-docentes](../.specs/features/import-planilha-docentes.md).

Em ambas, o professor ganha um usuário com senha provisória e troca obrigatória no primeiro acesso.

---

## 7. Conferir o resultado

### Na tela

- Compare os números do resultado com o resumo "✓ Reconhecido" do arquivo.
- Abra *Modulação → Turmas* e *Enturmação → Estudantes* e procure alguns nomes que você conhece.
- Abra a lista de erros do resultado. **Erros não abortam a importação:** o que deu certo foi gravado.
  Anote os erros, corrija o arquivo e importe de novo.

### No servidor (opcional, 1 minuto)

Na EC2, pelo Session Manager:

```bash
cd ~/seshat && C="docker compose -f docker-compose.aws.yml --env-file .env.aws"
$C exec -T db psql -U postgres -d seshat -Atc "select 'estudantes', count(*) from estudantes union all select 'responsaveis', count(*) from responsaveis union all select 'turmas', count(*) from turmas union all select 'servidores', count(*) from servidores union all select 'usuarios', count(*) from usuarios"
```

A saída tem uma linha por tabela, no formato `tabela|total`. Compare com o que o arquivo tinha.

---

## 8. Enviar os e-mails iniciais

Cada usuário recebe **código de acesso + senha provisória** por e-mail. A senha **não é guardada**: ela é
gerada no momento do envio, vai por e-mail e o primeiro acesso exige a troca. Reenviar gera uma senha nova e
**invalida a anterior**. Detalhes: [design](./superpowers/specs/2026-11-29-envio-credenciais-iniciais-design.md)
e [skill](../.claude/skills/seshat-credenciais-iniciais/SKILL.md).

### Quem entra na fila

Usuários da escola que ainda **não trocaram a senha**, não foram excluídos e têm **e-mail real**
(os endereços fictícios `@sem-email.invalid` ficam de fora). Quem já definiu a própria senha **nunca**
é alterado.

> **Verifique antes de enviar para alunos e responsáveis.** A especificação de alunos diz que a
> importação **não cria usuários de login**: só liga o responsável a um usuário que já tenha o mesmo
> e-mail. Já o design dos e-mails supõe que a carga cria esses usuários. Depois de importar os alunos,
> abra a tela de envio e veja se os perfis **estudante** e **pai/responsável** aparecem na fila.
> Se não aparecerem, **não force o envio**: avise a equipe técnica.

### Passo a passo

1. Abra *Manutenção → Carga de Dados → Enviar e-mails iniciais*.
2. Escolha um **Perfil** (por exemplo, `professor`) no filtro. A tabela mostra *Nome, Perfil, E-mail
   (parcialmente escondido), Código de acesso e Status*.
3. **Primeiro teste pequeno:** marque a caixa de **uma ou duas pessoas** (você mesmo, se tiver usuário
   com seu e-mail), clique em **"Enviar e-mails (1)"** e confirme em **"Enviar"** na janela
   *Enviar e-mails iniciais?*
4. Veja o resultado (uma linha como *"1 enviado · 0 falhas · 0 ignorados · 0 restantes"*) e **confira a
   caixa de entrada** (e o spam). *Ignorados* são pessoas que já definiram a própria senha. Se quiser ver o histórico de entregas, use o painel do [Resend](https://resend.com/emails).
5. Se chegou certo, envie para o perfil inteiro: escolha o **Perfil**, clique em
   **"Selecionar todos do filtro"** (só habilita com um perfil escolhido e sem busca ou status
   filtrados), depois em **"Enviar e-mails (todos)"** e confirme.
6. Se aparecer *"Há mais pendentes neste filtro: envie novamente para continuar"*, clique de novo. O limite
   é de **500 por chamada**, com pausa de 200 ms entre e-mails.
7. Repita por perfil, **começando pelos menores** (equipe gestora, coordenação, professores) e deixando
   alunos e responsáveis para depois do início das aulas, como no calendário do projeto.

### Estados na coluna "Status"

| Status | Significado | O que fazer |
|---|---|---|
| **Nunca enviado** | Ainda não houve envio | Enviar |
| **Enviado** | O e-mail foi aceito pelo provedor | Nada (reenviar só se a pessoa não recebeu) |
| **Falhou** | O provedor recusou ou deu erro | Veja a [seção 9](#9-problemas-comuns) e tente de novo |

Em caso de falha, **a senha anterior é restaurada**: quem já tinha uma senha válida não a perde.

---

## 9. Problemas comuns

| O que aparece | Causa provável | O que fazer |
|---|---|---|
| "Formato não aceito aqui. Este cartão aceita: …" | Arquivo no cartão errado (ex.: `.json` no cartão de Cursos) | Use o cartão certo ou o arquivo certo |
| "Arquivo não é um JSON válido" | O arquivo está cortado ou foi editado à mão | Gere o JSON de novo na automação |
| "Versão do JSON não suportada (esperada: 1)" | JSON de outra versão do contrato | Gere com a automação no contrato v1 |
| O JSON é de professores num cartão de alunos | Arquivo trocado | Use o cartão **Professores** para o JSON da grade |
| Erro **413** (ou erro de tamanho) | Arquivo acima de **10 MB** | Divida o arquivo ou peça uma versão menor |
| Erro **524** ou a tela fica sem resposta | O Cloudflare cortou a resposta de um pedido longo | **Não clique de novo.** Espere, confira ([seção 7](#7-conferir-o-resultado)) e reimporte se faltar |
| `turma "X" não encontrada` | Alunos ainda não importados, ou sigla diferente | Importe os alunos antes; confira a sigla |
| "sigla ambígua" | Duas turmas com a mesma sigla | Corrija o cadastro de turmas e importe de novo |
| `curso "X" não encontrado` / `turno "X" não encontrado` | Nome diferente do cadastrado ou turno não criado | Cadastre o turno ([B0](#passo-b0-cadastrar-os-turnos-à-mão)) e confira os acentos |
| Erro `campo obrigatório vazio em <tabela>.escola_id` (código 23502) em qualquer importação | O banco não tem o valor padrão de `escola_id` | Aplique `scripts/migrate-escola-id-padrao.sql` (passo 7 do [roteiro de deploy](./deploy-producao.md)) e **importe o mesmo arquivo de novo**: é seguro |
| Erro 500 ao **criar o administrador da escola** (*Plataforma → Escolas → Criar Admin*) | Defeito corrigido em 30/11/2026: o papel era gravado sem `escola_id` | Atualize a EC2 (`git pull` e reconstruir o `api-server`) e veja o roteiro de deploy |
| Acentos viraram `Ã©` | CSV salvo fora de UTF-8 | Salve de novo como **CSV UTF-8** |
| Erro ao importar professores citando o papel `professor` ou `coordenador` | Papéis não foram criados | Peça à equipe técnica para rodar o `seed-admin` ([roteiro](./deploy-producao.md)) |
| Servidor "com e-mail pendente" | Professor sem e-mail no arquivo | Preencha o e-mail e reimporte; só então ele entra na fila |
| E-mail não chega | Modo "captura local" (sem Resend), spam, ou domínio sem verificação | Confira *Administração → Diagnóstico de E-mail* (deve ser **Resend**), a pasta de spam e o domínio em [Resend → Domains](https://resend.com/domains) |
| "Não foi possível enviar os e-mails" | Falha de rede ou do provedor | Tente de novo; se repetir, veja os registros do `api-server` com a equipe técnica |

---

## 10. Refazer, corrigir e voltar atrás

- **Reimportar é seguro.** Alunos e responsáveis são atualizados, nunca duplicados. Valores vazios não
  apagam dados existentes. Para **corrigir um dado**, corrija o arquivo e importe de novo.
- **A única substituição** é a grade de professores com `grade_completa: true` (ano e semestre do arquivo).
- **Não há botão "desfazer".** Para voltar a um estado anterior, restaure o backup da
  [seção 1](#1-antes-de-começar), seguindo a restauração do script
  [`scripts/backup-db.sh`](../scripts/backup-db.sh) (cabeçalho do arquivo) e testando antes com
  `./scripts/testar-backup.sh restauracao`. **Restaurar apaga o que foi importado depois do backup**,
  então combine com a equipe técnica.
- **Importou o arquivo errado?** Restaure o backup feito logo antes (por isso o backup antes de cada
  importação) em vez de tentar apagar linha a linha.

---

## 11. Checklist final

- [ ] Backup feito antes de cada importação
- [ ] Alunos importados, resumo copiado e guardado
- [ ] Professores e grade importados, resumo copiado e guardado
- [ ] Contagens conferidas na tela e (opcional) no servidor
- [ ] Erros do resultado lidos, anotados e tratados
- [ ] Teste de e-mail recebido na caixa de entrada
- [ ] E-mails iniciais enviados primeiro a um grupo pequeno, depois por perfil
- [ ] Perfis estudante e pai/responsável conferidos na fila de envio
- [ ] Arquivos de importação guardados em local seguro (contêm dados pessoais) e **apagados** dos
      computadores e e-mails quando não forem mais necessários (LGPD)

---

## 12. Links úteis

**Neste repositório**

- [Roteiro de deploy em produção](./deploy-producao.md)
- [Visão geral das importações](../.specs/features/import.md)
- [Base de alunos (JSON v1)](../.specs/features/import-base-alunos.md) ·
  [Professores e grade (JSON v1)](../.specs/features/import-professores-seshat.md) ·
  [Planilha de docentes](../.specs/features/import-planilha-docentes.md)
- [Cursos](../.specs/features/import-cursos.md) · [Disciplinas](../.specs/features/import-disciplinas.md) ·
  [Turmas](../.specs/features/import-turmas.md) · [Estudantes](../.specs/features/import-estudantes.md) ·
  [Professores (CSV)](../.specs/features/import-professores.md)
- [E-mails iniciais: design](./superpowers/specs/2026-11-29-envio-credenciais-iniciais-design.md) ·
  [Mailer](../.specs/features/mailer.md)
- [Script de backup](../scripts/backup-db.sh) · [Teste do backup](../scripts/testar-backup.sh)

**Fora do repositório**

- [Session Manager da AWS: como abrir o terminal da EC2](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager.html)
- [Resend: histórico de e-mails enviados](https://resend.com/emails) ·
  [Resend: domínios](https://resend.com/domains)
- [Cloudflare: erros 5xx, incluindo o 524](https://developers.cloudflare.com/support/troubleshooting/cloudflare-errors/troubleshooting-cloudflare-5xx-errors/)
