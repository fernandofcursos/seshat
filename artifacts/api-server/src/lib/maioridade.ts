/**
 * Maioridade (18 anos). Usado no portal do estudante e na troca da própria foto (Meu Perfil).
 */

type DataNascimento = string | Date | null | undefined;

/** Data de nascimento como data local (ano, mês, dia). "YYYY-MM-DD" é lido sem fuso, para não andar um dia. */
function paraDataLocal(dataNascimento: Exclude<DataNascimento, null | undefined>): Date | null {
  if (dataNascimento instanceof Date) return Number.isNaN(dataNascimento.getTime()) ? null : dataNascimento;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dataNascimento);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(dataNascimento);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Idade em anos completos em `hoje`; null sem data (ou data inválida). */
export function calcularIdade(dataNascimento: DataNascimento, hoje: Date = new Date()): number | null {
  if (!dataNascimento) return null;
  const nasc = paraDataLocal(dataNascimento);
  if (!nasc) return null;
  let idade = hoje.getFullYear() - nasc.getFullYear();
  const m = hoje.getMonth() - nasc.getMonth();
  if (m < 0 || (m === 0 && hoje.getDate() < nasc.getDate())) idade--;
  return idade;
}

/** Maior de idade só com data conhecida e idade ≥ 18; sem data → menor. */
export function isMaiorDeIdade(dataNascimento: DataNascimento, hoje: Date = new Date()): boolean {
  const idade = calcularIdade(dataNascimento, hoje);
  return idade !== null && idade >= 18;
}

/**
 * Estudante menor de 18 anos: tem o role `estudante` OU um registro de estudante ligado, e a idade
 * (data do estudante ligado, com fallback para a do usuário) é < 18 ou desconhecida.
 */
export function ehEstudanteMenor(
  dados: {
    roles: string[];
    estudante: { dataNascimento: DataNascimento } | null | undefined;
    dataNascimentoUsuario: DataNascimento;
  },
  hoje: Date = new Date(),
): boolean {
  const ehEstudante = dados.roles.includes("estudante") || !!dados.estudante;
  if (!ehEstudante) return false;
  return !isMaiorDeIdade(dados.estudante?.dataNascimento || dados.dataNascimentoUsuario, hoje);
}
