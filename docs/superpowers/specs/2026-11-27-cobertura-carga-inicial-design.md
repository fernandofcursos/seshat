# Relatório de cobertura na importação (carga inicial) — design curto

- **Data:** 2026-11-27
- **Tamanho:** mudança pequena
- **Origem:** análise das importações JSON (`alunos-seshat`, `professores-seshat`) contra as automações do repositório `automacao_etsm`.

## Intenção

Fazer a carga inicial de alunos/responsáveis e de professores/grade pela tela Importar, primeiro em desenvolvimento.
A carga está pronta quando **mais de 98%** entrar. Hoje a tela não mostra porcentagem e lista erros um a um com nomes,
o que impede medir e impede compartilhar o resultado sem expor dados pessoais.

## Constatações da análise

- Os contratos zod (`lib/importar-*/contrato.ts`) batem com o que `*_saida.py`/`*_montagem.py` geram, incluindo `servidores[].cursos`.
- Ordem obrigatória: alunos antes de professores (a de alunos cria turnos, cursos e turmas).
- Limites atuais (10 MB, 600 s) comportam os arquivos esperados.
- Nenhum bloqueio encontrado no código; o que falta é medir com os dados reais.

## Objetivos

- Mostrar, no resultado de cada importação, a porcentagem de cobertura:
  - **Alunos:** (criados + atualizados) ÷ alunos no JSON.
  - **Professores:** servidores gravados ÷ servidores no JSON; e grades substituídas ÷ servidores com `grade_completa = true`.
- Agrupar os erros por motivo com contagem, **sem nomes de pessoas** (siglas de turma e nomes de disciplina ficam, não são dados pessoais).
- Manter a lista nominal, recolhida, abaixo do resumo.
- Indicar visualmente se cada porcentagem passou de 98%.

## Não-objetivos

- Simulação/dry-run; mudanças no contrato v1; mudanças nas regras de importação (essas virão depois, conforme os motivos que o resumo revelar).

## Anti-objetivos

- O resumo agrupado conter nome, CPF, telefone, e-mail ou chave de aluno/servidor/responsável.

## Abordagens

1. **Relatório de cobertura na tela (escolhida).** Porcentagem + erros agrupados por motivo; o usuário cola o resumo anônimo, as causas são corrigidas e a importação é repetida (é idempotente).
2. Simulação antes de gravar — descartada: a importação é idempotente e o banco de dev é recriável.
3. Rodar com os JSONs reais neste ambiente — descartada: levaria dados pessoais de alunos para um container na nuvem.

## Desenho

- **API (chamada minha):** uma função pura em `lib/` calcula `cobertura` e `errosPorMotivo` a partir do resultado e do contrato;
  as rotas `POST /api/import/alunos-seshat` e `/professores-seshat` passam a devolver esses campos além dos atuais (aditivo, nada quebra).
  - Motivo = mensagem de erro sem o prefixo que identifica a pessoa (`Aluno "…": `, `Servidor "…": `); o restante (sigla de turma, disciplina, causa) é a chave do agrupamento.
  - Ordenado por contagem decrescente.
- **Tela:** nos cards 6 (alunos) e de professores, bloco "Cobertura" com as porcentagens (verde quando superior a 98%, vermelho caso contrário),
  tabela "motivo × quantidade" com botão "Copiar resumo" (texto puro), e a lista nominal atual em um `<details>` recolhido.
- **Testes:** unitários da função (cálculo, agrupamento, ausência de nomes no resumo) e da rota (campos novos presentes).

## Para o construtor

Layout fino do bloco, texto exato do resumo copiado, nomes dos campos.
