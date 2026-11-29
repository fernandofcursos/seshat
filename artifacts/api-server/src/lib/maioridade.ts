/**
 * Maioridade (18 anos). Usado no portal do estudante e na troca da própria foto (Meu Perfil).
 *
 * A idade compara só partes de calendário (ano, mês, dia). A data de nascimento é lida como está
 * gravada ("YYYY-MM-DD", sem conversão de fuso), então não "anda" um dia. Já `hoje` é o dia de
 * calendário local do servidor (como antes): perto da meia-noite, o dia de referência segue o fuso
 * do servidor, não o do usuário.
 */

type DataNascimento = string | Date | null | undefined;
type Dia = { ano: number; mes: number; dia: number };

/** Partes de calendário da data de nascimento; null se ausente ou inválida. */
function partesNascimento(dataNascimento: DataNascimento): Dia | null {
  if (!dataNascimento) return null;
  let ano: number, mes: number, dia: number;
  if (dataNascimento instanceof Date) {
    if (Number.isNaN(dataNascimento.getTime())) return null;
    // Data pura vinda do banco/JSON é meia-noite UTC: as partes UTC são o dia gravado
    ano = dataNascimento.getUTCFullYear(); mes = dataNascimento.getUTCMonth() + 1; dia = dataNascimento.getUTCDate();
  } else {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dataNascimento);
    if (!m) return null;
    ano = Number(m[1]); mes = Number(m[2]); dia = Number(m[3]);
  }
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  return { ano, mes, dia };
}

/** Idade em anos completos no dia de calendário de `hoje`; null sem data (ou data inválida). */
export function calcularIdade(dataNascimento: DataNascimento, hoje: Date = new Date()): number | null {
  const nasc = partesNascimento(dataNascimento);
  if (!nasc) return null;
  const h = { ano: hoje.getFullYear(), mes: hoje.getMonth() + 1, dia: hoje.getDate() };
  let idade = h.ano - nasc.ano;
  if (h.mes < nasc.mes || (h.mes === nasc.mes && h.dia < nasc.dia)) idade--;
  return idade;
}

/** Maior de idade só com data conhecida e idade ≥ 18; sem data → menor. */
export function isMaiorDeIdade(dataNascimento: DataNascimento, hoje: Date = new Date()): boolean {
  const idade = calcularIdade(dataNascimento, hoje);
  return idade !== null && idade >= 18;
}

/**
 * Estudante menor de 18 anos: tem o role `estudante` OU um registro de estudante ligado, e a idade
 * pela data do ESTUDANTE ligado (administrada pela secretaria) é < 18. Sem estudante ligado, ou sem
 * data nele → menor. A data do usuário não conta: ele mesmo a edita no Meu Perfil.
 * Quem não é estudante em nenhum dos dois sentidos fica fora da regra.
 */
export function ehEstudanteMenor(
  dados: { roles: string[]; estudante: { dataNascimento: DataNascimento } | null | undefined },
  hoje: Date = new Date(),
): boolean {
  const ehEstudante = dados.roles.includes("estudante") || !!dados.estudante;
  if (!ehEstudante) return false;
  return !isMaiorDeIdade(dados.estudante?.dataNascimento, hoje);
}
