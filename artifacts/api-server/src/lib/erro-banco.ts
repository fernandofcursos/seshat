// Descreve um erro do Postgres sem dados pessoais: só o código (SQLSTATE) e nomes de
// regras, tabelas e colunas. Nunca usa `detail`, valores, parâmetros ou a SQL — é o que
// as importações mostram ao usuário no lugar do genérico "erro ao gravar".

type ErroPg = { code?: unknown; constraint?: unknown; table?: unknown; column?: unknown; message?: unknown };

const DESCRICOES: Record<string, string> = {
  "23505": "valor duplicado",
  "23514": "viola a regra",
  "23502": "campo obrigatório vazio",
  "23503": "referência inexistente",
  "22001": "texto longo demais",
  "22P02": "valor em formato inválido",
  "42703": "coluna inexistente",
  "42P01": "tabela inexistente",
  "42501": "sem permissão (RLS)",
};

// Mensagens do pg para coluna/tabela inexistente só trazem identificadores entre aspas duplas.
const SO_IDENTIFICADORES = /^(column|relation) "[\w.]+"( of relation "[\w.]+")? does not exist$/;

const texto = (v: unknown) => (typeof v === "string" && v ? v : null);

function erroPg(err: unknown): ErroPg | null {
  if (!err || typeof err !== "object") return null;
  const e = err as ErroPg & { cause?: unknown };
  if (texto(e.code)) return e;
  const causa = e.cause as ErroPg | undefined;
  return causa && typeof causa === "object" && texto(causa.code) ? causa : null;
}

export function descreverErroBanco(err: unknown, generica = "erro ao gravar"): string {
  const pg = erroPg(err);
  if (!pg) return generica;
  const code = texto(pg.code)!;
  const descricao = DESCRICOES[code];
  if (!descricao) return `${generica} (${code})`;

  const constraint = texto(pg.constraint);
  const tabela = texto(pg.table);
  const coluna = texto(pg.column);
  const mensagem = texto(pg.message);
  let alvo: string | null = null;
  if (code === "23514" || code === "23505" || code === "23503") alvo = constraint;
  else if (code === "23502" && coluna) alvo = tabela ? `${tabela}.${coluna}` : coluna;
  else if ((code === "42703" || code === "42P01") && mensagem && SO_IDENTIFICADORES.test(mensagem)) alvo = mensagem;

  if (!alvo) return `${generica} (${code}: ${descricao})`;
  const ligacao = code === "23514" ? " " : code === "42703" || code === "42P01" ? " — " : " em ";
  return `${generica} (${code}: ${descricao}${ligacao}${alvo})`;
}
