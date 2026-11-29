/**
 * Padrão LIKE da busca por nome em GET /api/usuarios.
 * Escapa os curingas do LIKE (`%`, `_`) e a barra invertida — o caractere de escape padrão do
 * PostgreSQL — para que o termo digitado seja casado literalmente, em qualquer parte do nome.
 * Retorna null quando não há termo (vazio ou só espaços): nesse caso não se aplica filtro.
 */
export function padraoBuscaNome(termo: string | null | undefined): string | null {
  const limpo = (termo ?? "").trim();
  if (!limpo) return null;
  return `%${limpo.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}
