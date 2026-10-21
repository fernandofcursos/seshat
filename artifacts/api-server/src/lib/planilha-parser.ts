// artifacts/api-server/src/lib/planilha-parser.ts
import * as XLSX from "xlsx";

export interface LinhaRaw {
  turno: string;
  turma: string;
  disciplina: string;
  email: string;
  aba: string;
  linha: number;
}

export interface CursoExtraido {
  sigla: string;
}

export interface TurmaExtraida {
  sigla: string;
  cursoSigla: string;
  turnoNome: string;
  ano: number | null;
  semestre: number | null;
}

export interface DisciplinaExtraida {
  nome: string;
  cursoSigla: string;
  turnoNome: string;
}

export interface ProfessorExtraido {
  email: string;
  nome: string;
  disciplinas: Array<{ disciplinaNome: string; turnoNome: string; cursoSigla: string }>;
}

function findCol(headers: string[], candidates: string[]): string | undefined {
  return headers.find(h => candidates.includes(h.trim().toUpperCase()));
}

function parseSufixo(turma: string): { sigla: string; ano: number | null; semestre: number | null } {
  const m = turma.match(/^(.+?)\s*\((\d{4})\.([12])\)\s*$/);
  if (m) return { sigla: m[1].trim(), ano: Number(m[2]), semestre: Number(m[3]) };
  return { sigla: turma.trim(), ano: null, semestre: null };
}

function cursoSiglaFrom(turmaSigla: string): string | null {
  const idx = turmaSigla.indexOf("_");
  if (idx <= 0) return null;
  return turmaSigla.substring(0, idx).toUpperCase();
}

function nomeFromEmail(email: string): string {
  const local = email.split("@")[0] ?? email;
  return local.charAt(0).toUpperCase() + local.slice(1);
}

export function parsePlanilha(buffer: Buffer): LinhaRaw[] {
  const wb = XLSX.read(buffer, { type: "buffer" });
  const linhas: LinhaRaw[] = [];

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    const rows: Record<string, string>[] = XLSX.utils.sheet_to_json(ws, { defval: "" });

    if (rows.length === 0) continue;
    const headers = Object.keys(rows[0]).map(h => h.trim().toUpperCase());

    const colTurno = findCol(headers, ["TURNO"]);
    const colTurma = findCol(headers, ["TURMA"]);
    const colDisc  = findCol(headers, ["DISCIPLINA"]);
    const colEmail = findCol(headers, ["EMAIL", "E-MAIL"]);

    if (!colTurno || !colTurma || !colDisc) continue;

    // Mapear de volta para chaves originais
    const originalHeaders = Object.keys(rows[0]);
    const keyTurno = originalHeaders.find(h => h.trim().toUpperCase() === colTurno)!;
    const keyTurma = originalHeaders.find(h => h.trim().toUpperCase() === colTurma)!;
    const keyDisc  = originalHeaders.find(h => h.trim().toUpperCase() === colDisc)!;
    const keyEmail = colEmail ? originalHeaders.find(h => h.trim().toUpperCase() === colEmail) : undefined;

    rows.forEach((row, i) => {
      const turno      = String(row[keyTurno]  ?? "").trim();
      const turma      = String(row[keyTurma]  ?? "").trim();
      const disciplina = String(row[keyDisc]   ?? "").trim();
      const email      = keyEmail ? String(row[keyEmail] ?? "").trim().toLowerCase() : "";

      if (!turno || !turma || !disciplina) return;
      const upper = `${turno} ${turma} ${disciplina}`.toUpperCase();
      if (upper.includes("TURNO") && upper.includes("TURMA") && upper.includes("DISCIPLINA")) return;

      linhas.push({ turno, turma, disciplina, email, aba: sheetName, linha: i + 2 });
    });
  }

  return linhas;
}

export function extrairCursos(linhas: LinhaRaw[]): CursoExtraido[] {
  const seen = new Set<string>();
  const result: CursoExtraido[] = [];
  for (const l of linhas) {
    const { sigla: turmaSigla } = parseSufixo(l.turma);
    const sigla = cursoSiglaFrom(turmaSigla);
    if (!sigla || seen.has(sigla)) continue;
    seen.add(sigla);
    result.push({ sigla });
  }
  return result;
}

export function extrairTurmas(linhas: LinhaRaw[]): TurmaExtraida[] {
  const seen = new Set<string>();
  const result: TurmaExtraida[] = [];
  for (const l of linhas) {
    const { sigla, ano, semestre } = parseSufixo(l.turma);
    const cursoSigla = cursoSiglaFrom(sigla);
    if (!cursoSigla) continue;
    const key = `${sigla}|${l.turno}|${ano}|${semestre}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ sigla, cursoSigla, turnoNome: l.turno, ano, semestre });
  }
  return result;
}

export function extrairDisciplinas(linhas: LinhaRaw[]): DisciplinaExtraida[] {
  const seen = new Set<string>();
  const result: DisciplinaExtraida[] = [];
  for (const l of linhas) {
    const { sigla: turmaSigla } = parseSufixo(l.turma);
    const cursoSigla = cursoSiglaFrom(turmaSigla);
    if (!cursoSigla) continue;
    const key = `${l.disciplina}|${cursoSigla}|${l.turno}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ nome: l.disciplina, cursoSigla, turnoNome: l.turno });
  }
  return result;
}

export function extrairProfessores(linhas: LinhaRaw[]): ProfessorExtraido[] {
  const byEmail = new Map<string, ProfessorExtraido>();
  for (const l of linhas) {
    if (!l.email || !l.email.includes("@")) continue;
    const { sigla: turmaSigla } = parseSufixo(l.turma);
    const cursoSigla = cursoSiglaFrom(turmaSigla);
    if (!cursoSigla) continue;

    if (!byEmail.has(l.email)) {
      byEmail.set(l.email, {
        email: l.email,
        nome: nomeFromEmail(l.email),
        disciplinas: [],
      });
    }
    byEmail.get(l.email)!.disciplinas.push({
      disciplinaNome: l.disciplina,
      turnoNome: l.turno,
      cursoSigla,
    });
  }
  return Array.from(byEmail.values());
}
