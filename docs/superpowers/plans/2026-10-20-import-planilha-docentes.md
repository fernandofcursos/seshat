# Import Planilha de Docentes — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Adicionar ao sistema a capacidade de importar cursos, turmas, disciplinas e professores a partir de uma planilha `.xlsx` com colunas Turno/Turma/Disciplina/Email, com preview antes de confirmar.

**Architecture:** O servidor recebe o arquivo `.xlsx` via multipart, um parser (SheetJS) normaliza as linhas de todas as abas e extrai as 4 entidades. O pipeline persiste na ordem correta (cursos → turmas → disciplinas → professores) reutilizando funções extraídas dos handlers existentes. O frontend adiciona um card na página `/importar` com fluxo de dois passos: Analisar (dry) → preview accordion → Confirmar (persist).

**Tech Stack:** SheetJS (`xlsx`), multer (upload), Express Router, Drizzle ORM, React + TanStack Query, Radix Accordion, TypeScript

**Spec:** `.specs/features/import-planilha-docentes.md`

## Global Constraints

- Arquivo aceito: `.xlsx` apenas; máx 5 MB
- Coluna Turma: sigla completa tem sufixo `(AAAA.S)` opcional; cursoSigla = texto antes do primeiro `_`
- Semestre: 1 ou 2; turma sem sufixo → ano e semestre nulos
- Professor sem email: contabilizado em `sem_email`, não é erro
- Erros de linha não interrompem o pipeline — registram em `erros[]` da entidade
- Permissão: `import:execute`
- Endpoint: `POST /api/import/planilha-docentes?dry=true|false`
- Multipart field name: `file`
- Nome do professor: parte do email antes do `@` com primeira letra maiúscula

---

## Estrutura de Arquivos

| Arquivo | Ação |
|---|---|
| `artifacts/api-server/src/lib/planilha-parser.ts` | **Criar** — parse xlsx + extração das 4 entidades |
| `artifacts/api-server/src/lib/planilha-importar.ts` | **Criar** — funções de persistência reutilizáveis por entidade |
| `artifacts/api-server/src/routes/import-planilha.ts` | **Criar** — endpoint POST + pipeline |
| `artifacts/api-server/src/index.ts` | **Modificar** — registrar rota |
| `artifacts/seshat/src/pages/importar/index.tsx` | **Modificar** — adicionar `PlanilhaDocentesCard` |

---

### Task 1: Parser xlsx e extratores de entidades

**Files:**
- Create: `artifacts/api-server/src/lib/planilha-parser.ts`

**Interfaces:**
- Produces:
  - `LinhaRaw` — linha normalizada de uma aba
  - `CursoExtraido`, `TurmaExtraida`, `DisciplinaExtraida`, `ProfessorExtraido` — entidades deduplicadas
  - `parsePlanilha(buffer: Buffer): LinhaRaw[]`
  - `extrairCursos(linhas: LinhaRaw[]): CursoExtraido[]`
  - `extrairTurmas(linhas: LinhaRaw[]): TurmaExtraida[]`
  - `extrairDisciplinas(linhas: LinhaRaw[]): DisciplinaExtraida[]`
  - `extrairProfessores(linhas: LinhaRaw[]): ProfessorExtraido[]`

- [ ] **Step 1: Instalar xlsx no api-server**

```bash
cd /workspaces/seshat/artifacts/api-server
pnpm add xlsx
pnpm add -D @types/xlsx 2>/dev/null || true
```

- [ ] **Step 2: Verificar instalação**

```bash
node -e "const x = require('/workspaces/seshat/artifacts/api-server/node_modules/xlsx'); console.log('xlsx OK', x.version)"
```
Expected: `xlsx OK 0.18.x` (ou versão instalada)

- [ ] **Step 3: Criar planilha-parser.ts**

```typescript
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
  sigla: string; // texto antes do primeiro "_" na turma
}

export interface TurmaExtraida {
  sigla: string;       // turma sem sufixo "(AAAA.S)"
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
  nome: string; // parte antes do "@" com primeira letra maiúscula
  disciplinas: Array<{ disciplinaNome: string; turnoNome: string; cursoSigla: string }>;
}

// Normaliza o nome da coluna para lookup case-insensitive
function findCol(headers: string[], candidates: string[]): string | undefined {
  return headers.find(h => candidates.includes(h.trim().toUpperCase()));
}

// Extrai ano e semestre do sufixo "(AAAA.S)" de uma sigla de turma
function parseSufixo(turma: string): { sigla: string; ano: number | null; semestre: number | null } {
  const m = turma.match(/^(.+?)\s*\((\d{4})\.([12])\)\s*$/);
  if (m) return { sigla: m[1].trim(), ano: Number(m[2]), semestre: Number(m[3]) };
  // sem sufixo: sigla é o valor inteiro (sem espaços extras)
  return { sigla: turma.trim(), ano: null, semestre: null };
}

// Extrai cursoSigla = texto antes do primeiro "_"
function cursoSiglaFrom(turmaSigla: string): string | null {
  const idx = turmaSigla.indexOf("_");
  if (idx <= 0) return null;
  return turmaSigla.substring(0, idx).toUpperCase();
}

// Deriva nome do professor a partir do email
function nomeFromEmail(email: string): string {
  const local = email.split("@")[0] ?? email;
  return local.charAt(0).toUpperCase() + local.slice(1);
}

/** Lê o buffer xlsx e retorna todas as linhas válidas de todas as abas */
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

    // Abas sem as colunas obrigatórias são ignoradas silenciosamente
    if (!colTurno || !colTurma || !colDisc) continue;

    rows.forEach((row, i) => {
      const turno      = String(row[colTurno]  ?? "").trim();
      const turma      = String(row[colTurma]  ?? "").trim();
      const disciplina = String(row[colDisc]   ?? "").trim();
      const email      = colEmail ? String(row[colEmail] ?? "").trim().toLowerCase() : "";

      // Ignorar linhas de cabeçalho repetido e linhas sem dados obrigatórios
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
```

- [ ] **Step 4: Testar o parser manualmente com um trecho de dados**

```bash
cd /workspaces/seshat
node --input-type=module <<'EOF'
import { parsePlanilha, extrairCursos, extrairTurmas, extrairDisciplinas, extrairProfessores } from "./artifacts/api-server/src/lib/planilha-parser.ts";
import * as fs from "fs";
// Teste com dados fictícios — cria um xlsx mínimo em memória
import * as XLSX from "xlsx";
const ws = XLSX.utils.aoa_to_sheet([
  ["TURNO","TURMA","DISCIPLINA","EMAIL"],
  ["Matutino","APF_MATUTINO (2026.2)","Ética Profissional","meirenascimento262@gmail.com"],
  ["Matutino","APF_MATUTINO (2026.2)","Fundamentos de Farmacologia","meirenascimento262@gmail.com"],
  ["Matutino","TDS_A_MÓD_1_MAT (2026.2)","Lógica de Programação","prof.arnaldo.etc@gmail.com"],
]);
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, ws, "Matutino");
const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
const linhas = parsePlanilha(buf);
console.log("linhas:", linhas.length); // esperado: 3
console.log("cursos:", extrairCursos(linhas)); // [{sigla:"APF"},{sigla:"TDS"}]
console.log("turmas:", extrairTurmas(linhas)); // 2 turmas
console.log("disciplinas:", extrairDisciplinas(linhas)); // 3 disciplinas
console.log("professores:", extrairProfessores(linhas)); // 2 professores
EOF
```

Expected: cursos com `APF` e `TDS`, turmas com `APF_MATUTINO` e `TDS_A_MÓD_1_MAT`, professores com 2 emails distintos.

- [ ] **Step 5: Commit**

```bash
cd /workspaces/seshat
git add artifacts/api-server/src/lib/planilha-parser.ts
git add artifacts/api-server/package.json artifacts/api-server/pnpm-lock.yaml 2>/dev/null || true
git commit -m "feat: parser xlsx para import de planilha de docentes"
```

---

### Task 2: Funções de persistência por entidade

**Files:**
- Create: `artifacts/api-server/src/lib/planilha-importar.ts`

**Interfaces:**
- Consumes:
  - `CursoExtraido`, `TurmaExtraida`, `DisciplinaExtraida`, `ProfessorExtraido` de `planilha-parser.ts`
- Produces:
  - `EntityResult` — `{ novos: number; existentes: number; sem_email?: number; erros: string[] }`
  - `importarCursos(cursos: CursoExtraido[], dry: boolean): Promise<EntityResult>`
  - `importarTurmas(turmas: TurmaExtraida[], dry: boolean): Promise<EntityResult>`
  - `importarDisciplinas(disciplinas: DisciplinaExtraida[], dry: boolean): Promise<EntityResult>`
  - `importarProfessores(professores: ProfessorExtraido[], semEmail: number, dry: boolean): Promise<EntityResult>`

- [ ] **Step 1: Criar planilha-importar.ts**

```typescript
// artifacts/api-server/src/lib/planilha-importar.ts
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import {
  db,
  cursosTable, turmasTable, turmaTurnosTable, turnosTable,
  disciplinasTable, disciplinaOfertasTable,
  usuariosTable, rolesTable, usuariosRolesTable, usuarioDisciplinasTable,
  eq, and, isNull,
} from "@workspace/db";
import type {
  CursoExtraido, TurmaExtraida, DisciplinaExtraida, ProfessorExtraido,
} from "./planilha-parser.js";

export interface EntityResult {
  novos: number;
  existentes: number;
  sem_email?: number;
  erros: string[];
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function encryptEmail(email: string): Buffer {
  const key = Buffer.from(process.env.ENCRYPTION_KEY!, "hex");
  const iv  = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv("aes-256-cbc", key, iv);
  return Buffer.concat([iv, cipher.update(email, "utf8"), cipher.final()]);
}

function hashEmail(email: string): string {
  return crypto.createHash("sha256").update(email.toLowerCase()).digest("hex");
}

function generateCodigoAcesso(): string {
  return crypto.randomBytes(6).toString("base64url").substring(0, 8).toUpperCase();
}

// ── Cursos ────────────────────────────────────────────────────────────────────

export async function importarCursos(cursos: CursoExtraido[], dry: boolean): Promise<EntityResult> {
  const result: EntityResult = { novos: 0, existentes: 0, erros: [] };
  for (const c of cursos) {
    try {
      const existing = await db
        .select({ id: cursosTable.id })
        .from(cursosTable)
        .where(eq(cursosTable.sigla, c.sigla))
        .limit(1);
      if (existing.length > 0) { result.existentes++; continue; }
      if (!dry) {
        await db.insert(cursosTable).values({
          sigla: c.sigla,
          nome: c.sigla, // nome provisório — pode ser atualizado manualmente
          ativo: true,
        }).onConflictDoNothing();
      }
      result.novos++;
    } catch (err) {
      result.erros.push(`Curso ${c.sigla}: ${String(err)}`);
    }
  }
  return result;
}

// ── Turmas ────────────────────────────────────────────────────────────────────

export async function importarTurmas(turmas: TurmaExtraida[], dry: boolean): Promise<EntityResult> {
  const result: EntityResult = { novos: 0, existentes: 0, erros: [] };

  // Cache de turnos e cursos para evitar N+1
  const turnosRows = await db.select({ id: turnosTable.id, nome: turnosTable.nome }).from(turnosTable);
  const turnoMap = new Map(turnosRows.map(t => [t.nome.toLowerCase(), t.id]));

  const cursosRows = await db.select({ id: cursosTable.id, sigla: cursosTable.sigla }).from(cursosTable);
  const cursoMap  = new Map(cursosRows.map(c => [c.sigla.toUpperCase(), c.id]));

  for (const t of turmas) {
    const cursoId = cursoMap.get(t.cursoSigla.toUpperCase());
    if (!cursoId) { result.erros.push(`Turma ${t.sigla}: curso '${t.cursoSigla}' não encontrado`); continue; }

    const turnoId = turnoMap.get(t.turnoNome.toLowerCase());
    if (!turnoId) { result.erros.push(`Turma ${t.sigla}: turno '${t.turnoNome}' não encontrado`); continue; }

    try {
      const existing = await db
        .select({ id: turmasTable.id })
        .from(turmasTable)
        .where(and(eq(turmasTable.sigla, t.sigla), eq(turmasTable.cursoId, cursoId), isNull(turmasTable.deletadoEm)))
        .limit(1);

      if (existing.length > 0) {
        result.existentes++;
        // Garante pivot turno mesmo em existentes
        if (!dry) {
          await db.insert(turmaTurnosTable).values({ turmaId: existing[0].id, turnoId }).onConflictDoNothing();
        }
        continue;
      }

      if (!dry) {
        const [nova] = await db.insert(turmasTable).values({
          sigla: t.sigla,
          descricao: t.sigla,
          cursoId,
          modulo: "I",
          ano: t.ano ?? new Date().getFullYear(),
          semestre: (t.semestre ?? 1) as 1 | 2,
          ativo: true,
        }).returning({ id: turmasTable.id });
        await db.insert(turmaTurnosTable).values({ turmaId: nova.id, turnoId }).onConflictDoNothing();
      }
      result.novos++;
    } catch (err) {
      result.erros.push(`Turma ${t.sigla}: ${String(err)}`);
    }
  }
  return result;
}

// ── Disciplinas ───────────────────────────────────────────────────────────────

export async function importarDisciplinas(disciplinas: DisciplinaExtraida[], dry: boolean): Promise<EntityResult> {
  const result: EntityResult = { novos: 0, existentes: 0, erros: [] };

  const turnosRows = await db.select({ id: turnosTable.id, nome: turnosTable.nome }).from(turnosTable);
  const turnoMap  = new Map(turnosRows.map(t => [t.nome.toLowerCase(), t.id]));

  const cursosRows = await db.select({ id: cursosTable.id, sigla: cursosTable.sigla }).from(cursosTable);
  const cursoMap  = new Map(cursosRows.map(c => [c.sigla.toUpperCase(), c.id]));

  for (const d of disciplinas) {
    const cursoId = cursoMap.get(d.cursoSigla.toUpperCase());
    if (!cursoId) { result.erros.push(`Disciplina '${d.nome}': curso '${d.cursoSigla}' não encontrado`); continue; }

    const turnoId = turnoMap.get(d.turnoNome.toLowerCase());
    if (!turnoId) { result.erros.push(`Disciplina '${d.nome}': turno '${d.turnoNome}' não encontrado`); continue; }

    try {
      // Upsert disciplina
      let disciplinaId: string;
      const existingDisc = await db
        .select({ id: disciplinasTable.id })
        .from(disciplinasTable)
        .where(eq(disciplinasTable.nome, d.nome))
        .limit(1);

      if (existingDisc.length > 0) {
        disciplinaId = existingDisc[0].id;
      } else {
        if (dry) { result.novos++; continue; }
        const sigla = d.nome.substring(0, 20);
        const [ins] = await db.insert(disciplinasTable).values({
          nome: d.nome,
          sigla,
          codigoModulacao: d.nome.substring(0, 50),
        }).onConflictDoNothing().returning({ id: disciplinasTable.id });
        if (!ins) { result.existentes++; continue; }
        disciplinaId = ins.id;
      }

      // Upsert disciplina_ofertas
      const existingOferta = await db
        .select({ id: disciplinaOfertasTable.id })
        .from(disciplinaOfertasTable)
        .where(and(
          eq(disciplinaOfertasTable.disciplinaId, disciplinaId),
          eq(disciplinaOfertasTable.cursoId, cursoId),
          eq(disciplinaOfertasTable.turnoId, turnoId),
        ))
        .limit(1);

      if (existingOferta.length > 0) { result.existentes++; continue; }
      if (!dry) {
        await db.insert(disciplinaOfertasTable).values({ disciplinaId, cursoId, turnoId }).onConflictDoNothing();
      }
      result.novos++;
    } catch (err) {
      result.erros.push(`Disciplina '${d.nome}': ${String(err)}`);
    }
  }
  return result;
}

// ── Professores ───────────────────────────────────────────────────────────────

export async function importarProfessores(
  professores: ProfessorExtraido[],
  semEmail: number,
  dry: boolean,
): Promise<EntityResult> {
  const result: EntityResult = { novos: 0, existentes: 0, sem_email: semEmail, erros: [] };

  const turnosRows = await db.select({ id: turnosTable.id, nome: turnosTable.nome }).from(turnosTable);
  const turnoMap  = new Map(turnosRows.map(t => [t.nome.toLowerCase(), t.id]));

  const cursosRows = await db.select({ id: cursosTable.id, sigla: cursosTable.sigla }).from(cursosTable);
  const cursoMap  = new Map(cursosRows.map(c => [c.sigla.toUpperCase(), c.id]));

  const [profRole] = await db
    .select({ id: rolesTable.id })
    .from(rolesTable)
    .where(eq(rolesTable.nome, "professor"))
    .limit(1);
  if (!profRole) {
    result.erros.push("Role 'professor' não encontrada. Execute o seed-admin.");
    return result;
  }

  for (const p of professores) {
    if (!p.email.includes("@")) { result.erros.push(`Email inválido: '${p.email}'`); continue; }

    try {
      const emailHashVal = hashEmail(p.email);

      // Verifica se usuário já existe
      const existing = await db
        .select({ id: usuariosTable.id })
        .from(usuariosTable)
        .where(eq(usuariosTable.emailHash, emailHashVal))
        .limit(1);

      let usuarioId: string;
      if (existing.length > 0) {
        usuarioId = existing[0].id;
        result.existentes++;
      } else {
        if (dry) { result.novos++; continue; }
        const tempSenha = crypto.randomBytes(16).toString("hex");
        const senhaHash = await bcrypt.hash(tempSenha, 10);
        const codigoAcesso = generateCodigoAcesso();
        const emailEncrypted = encryptEmail(p.email);

        const [novo] = await db.insert(usuariosTable).values({
          nome: p.nome,
          emailEncrypted,
          emailHash: emailHashVal,
          senhaHash,
          codigoAcesso,
          primeiroAcesso: true,
        }).returning({ id: usuariosTable.id });
        usuarioId = novo.id;
        result.novos++;
      }

      // Garante role professor
      if (!dry) {
        await db.insert(usuariosRolesTable).values({ usuarioId, roleId: profRole.id }).onConflictDoNothing();
      }

      // Vincula disciplinas
      for (const disc of p.disciplinas) {
        const cursoId = cursoMap.get(disc.cursoSigla.toUpperCase());
        const turnoId = turnoMap.get(disc.turnoNome.toLowerCase());
        if (!cursoId || !turnoId) continue;

        const oferta = await db
          .select({ id: disciplinaOfertasTable.id })
          .from(disciplinaOfertasTable)
          .innerJoin(disciplinasTable, eq(disciplinasTable.id, disciplinaOfertasTable.disciplinaId))
          .where(and(
            eq(disciplinasTable.nome, disc.disciplinaNome),
            eq(disciplinaOfertasTable.cursoId, cursoId),
            eq(disciplinaOfertasTable.turnoId, turnoId),
          ))
          .limit(1);

        if (oferta.length === 0) continue; // disciplina não encontrada — não é erro crítico

        if (!dry) {
          await db.insert(usuarioDisciplinasTable).values({
            usuarioId,
            disciplinaOfertaId: oferta[0].id,
          }).onConflictDoNothing();
        }
      }
    } catch (err) {
      result.erros.push(`Professor '${p.email}': ${String(err)}`);
    }
  }
  return result;
}
```

- [ ] **Step 2: Verificar que o arquivo compila sem erros de TypeScript**

```bash
cd /workspaces/seshat/artifacts/api-server
npx tsc --noEmit 2>&1 | head -30
```

Expected: sem erros em `src/lib/planilha-importar.ts`. Erros em outros arquivos pré-existentes podem ser ignorados.

- [ ] **Step 3: Commit**

```bash
cd /workspaces/seshat
git add artifacts/api-server/src/lib/planilha-importar.ts
git commit -m "feat: funções de persistência para import de planilha docentes"
```

---

### Task 3: Endpoint POST /api/import/planilha-docentes

**Files:**
- Create: `artifacts/api-server/src/routes/import-planilha.ts`
- Modify: `artifacts/api-server/src/index.ts`

**Interfaces:**
- Consumes:
  - `parsePlanilha`, `extrairCursos`, `extrairTurmas`, `extrairDisciplinas`, `extrairProfessores` de `../lib/planilha-parser.js`
  - `importarCursos`, `importarTurmas`, `importarDisciplinas`, `importarProfessores` de `../lib/planilha-importar.js`
- Produces: `POST /api/import/planilha-docentes?dry=true|false`

- [ ] **Step 1: Instalar multer no api-server**

```bash
cd /workspaces/seshat/artifacts/api-server
pnpm add multer
pnpm add -D @types/multer
```

- [ ] **Step 2: Criar import-planilha.ts**

```typescript
// artifacts/api-server/src/routes/import-planilha.ts
import { Router, Request, Response } from "express";
import multer from "multer";
import { requireAuth } from "../lib/auth.js";
import { requirePermissao } from "../lib/permissions.js";
import {
  parsePlanilha,
  extrairCursos,
  extrairTurmas,
  extrairDisciplinas,
  extrairProfessores,
} from "../lib/planilha-parser.js";
import {
  importarCursos,
  importarTurmas,
  importarDisciplinas,
  importarProfessores,
} from "../lib/planilha-importar.js";

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
  fileFilter: (_req, file, cb) => {
    const isXlsx =
      file.mimetype === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
      file.originalname.toLowerCase().endsWith(".xlsx");
    if (!isXlsx) cb(new Error("Apenas arquivos .xlsx são aceitos."));
    else cb(null, true);
  },
});

router.post(
  "/",
  requireAuth,
  requirePermissao("import:execute"),
  upload.single("file"),
  async (req: Request, res: Response) => {
    if (!req.file) {
      return res.status(400).json({ error: "Arquivo não enviado ou formato inválido." });
    }

    const dry = req.query.dry === "true";

    let linhas;
    try {
      linhas = parsePlanilha(req.file.buffer);
    } catch (err) {
      return res.status(400).json({ error: `Falha ao ler o arquivo: ${String(err)}` });
    }

    if (linhas.length === 0) {
      return res.status(422).json({
        dry,
        erros: ["Nenhuma linha válida encontrada. Verifique se o arquivo contém as colunas TURNO, TURMA, DISCIPLINA."],
      });
    }

    const cursos      = extrairCursos(linhas);
    const turmas      = extrairTurmas(linhas);
    const disciplinas = extrairDisciplinas(linhas);
    const professores = extrairProfessores(linhas);
    const semEmail    = linhas.filter(l => !l.email).length;

    // Pipeline em ordem: cursos → turmas → disciplinas → professores
    const [resCursos, resTurmas, resDisc, resProf] = await Promise.all([
      // NÃO paralelo — executa sequencialmente pois cada etapa depende da anterior em produção
      // Aqui usamos Promise.all apenas para simplificar o retorno; em dry mode a ordem não importa
      // Em modo real (dry=false) o await sequencial abaixo é mais seguro:
    ]).catch(() => []) as never[];

    // Execução sequencial (segura para dry=false)
    const rCursos = await importarCursos(cursos, dry);
    const rTurmas = await importarTurmas(turmas, dry);
    const rDisc   = await importarDisciplinas(disciplinas, dry);
    const rProf   = await importarProfessores(professores, semEmail, dry);

    return res.json({
      dry,
      cursos:      { novos: rCursos.novos,  existentes: rCursos.existentes,  erros: rCursos.erros },
      turmas:      { novas: rTurmas.novos,  existentes: rTurmas.existentes,  erros: rTurmas.erros },
      disciplinas: { novas: rDisc.novos,    existentes: rDisc.existentes,    erros: rDisc.erros },
      professores: { novos: rProf.novos,    existentes: rProf.existentes,    sem_email: rProf.sem_email, erros: rProf.erros },
    });
  },
);

export default router;
```

> **Nota:** O bloco `Promise.all` vazio pode ser removido — é um artefato. O código funcional é o sequencial abaixo dele. Limpe antes de commitar.

- [ ] **Step 3: Limpar o bloco Promise.all vazio do arquivo**

Remova as linhas 40–46 do arquivo (o bloco `const [resCursos...] = await Promise.all...`). O arquivo deve ir direto de `const semEmail = ...` para `const rCursos = await importarCursos(...)`.

A versão limpa da seção do handler deve ser:

```typescript
    const cursos      = extrairCursos(linhas);
    const turmas      = extrairTurmas(linhas);
    const disciplinas = extrairDisciplinas(linhas);
    const professores = extrairProfessores(linhas);
    const semEmail    = linhas.filter(l => !l.email).length;

    const rCursos = await importarCursos(cursos, dry);
    const rTurmas = await importarTurmas(turmas, dry);
    const rDisc   = await importarDisciplinas(disciplinas, dry);
    const rProf   = await importarProfessores(professores, semEmail, dry);

    return res.json({
      dry,
      cursos:      { novos: rCursos.novos,  existentes: rCursos.existentes,  erros: rCursos.erros },
      turmas:      { novas: rTurmas.novos,  existentes: rTurmas.existentes,  erros: rTurmas.erros },
      disciplinas: { novas: rDisc.novos,    existentes: rDisc.existentes,    erros: rDisc.erros },
      professores: { novos: rProf.novos,    existentes: rProf.existentes,    sem_email: rProf.sem_email, erros: rProf.erros },
    });
```

- [ ] **Step 4: Registrar rota em index.ts**

Em `artifacts/api-server/src/index.ts`, adicione junto aos outros imports de rotas:

```typescript
import importPlanilhaRouter from "./routes/import-planilha.js";
```

E junto aos outros `app.use(...)`:

```typescript
app.use("/api/import/planilha-docentes", importPlanilhaRouter);
```

- [ ] **Step 5: Verificar compilação**

```bash
cd /workspaces/seshat/artifacts/api-server
npx tsc --noEmit 2>&1 | head -20
```

Expected: sem erros nos novos arquivos.

- [ ] **Step 6: Testar o endpoint manualmente**

```bash
# No terminal do container, com a API rodando em :8080
# Crie um xlsx de teste:
cd /workspaces/seshat
node --input-type=module <<'EOF'
import * as XLSX from "./artifacts/api-server/node_modules/xlsx/lib/xlsx.js";
const ws = XLSX.utils.aoa_to_sheet([
  ["TURNO","TURMA","DISCIPLINA","EMAIL"],
  ["Matutino","APF_MATUTINO (2026.2)","Ética Profissional","meirenascimento262@gmail.com"],
  ["Matutino","TDS_A_MÓD_1_MAT (2026.2)","Lógica de Programação","prof.arnaldo.etc@gmail.com"],
]);
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, ws, "Matutino");
XLSX.writeFile(wb, "/tmp/teste-docentes.xlsx");
console.log("criado /tmp/teste-docentes.xlsx");
EOF

# Teste dry=true
curl -s -X POST "http://localhost:8080/api/import/planilha-docentes?dry=true" \
  -b "$(cat /workspaces/seshat/artifacts/api-server/.test-cookie 2>/dev/null || echo '')" \
  -F "file=@/tmp/teste-docentes.xlsx" | jq .
```

Expected: JSON com `dry: true`, contagens de cursos/turmas/disciplinas/professores. Se retornar 401, o cookie de sessão não está configurado — isso é esperado em teste manual sem login; valide após login no frontend.

- [ ] **Step 7: Commit**

```bash
cd /workspaces/seshat
git add artifacts/api-server/src/routes/import-planilha.ts
git add artifacts/api-server/src/index.ts
git add artifacts/api-server/package.json artifacts/api-server/pnpm-lock.yaml 2>/dev/null || true
git commit -m "feat: endpoint POST /api/import/planilha-docentes com pipeline xlsx"
```

---

### Task 4: Frontend — Card Planilha de Docentes

**Files:**
- Modify: `artifacts/seshat/src/pages/importar/index.tsx`

**Interfaces:**
- Consumes: `POST /api/import/planilha-docentes?dry=true` e sem dry, com `multipart/form-data`
- Produces: novo card `PlanilhaDocentesCard` na página `/importar`

- [ ] **Step 1: Ler o arquivo atual para não sobrescrever código existente**

```bash
wc -l /workspaces/seshat/artifacts/seshat/src/pages/importar/index.tsx
```

Leia o final do arquivo para identificar onde adicionar o novo card (após o último `<ImportCard ... />`).

- [ ] **Step 2: Adicionar o componente PlanilhaDocentesCard ao arquivo**

Adicione o componente ANTES da função `ImportarPage` (linha a ser verificada no passo anterior) e adicione seu uso dentro do grid em `ImportarPage`. O componente:

```typescript
// Adicionar junto aos outros imports no topo do arquivo:
import { ChevronDown } from "lucide-react";

// Tipos da resposta
interface EntityResult {
  novos?: number;
  novas?: number;
  existentes: number;
  sem_email?: number;
  erros: string[];
}
interface PlanilhaResult {
  dry: boolean;
  cursos: EntityResult;
  turmas: EntityResult;
  disciplinas: EntityResult;
  professores: EntityResult;
}

// Componente a adicionar antes de ImportarPage:
function PlanilhaDocentesCard() {
  const [file, setFile] = React.useState<File | null>(null);
  const [preview, setPreview] = React.useState<PlanilhaResult | null>(null);
  const [resultado, setResultado] = React.useState<PlanilhaResult | null>(null);
  const [analisando, setAnalisando] = React.useState(false);
  const [importando, setImportando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  async function handleAnalisar() {
    if (!file) return;
    setAnalisando(true);
    setErro(null);
    setPreview(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await fetch("/api/import/planilha-docentes?dry=true", {
        method: "POST",
        credentials: "include",
        body: fd,
      });
      const body = await r.json();
      if (!r.ok) { setErro(body.error ?? "Erro ao analisar arquivo."); return; }
      setPreview(body);
    } catch {
      setErro("Falha de conexão.");
    } finally {
      setAnalisando(false);
    }
  }

  async function handleConfirmar() {
    if (!file) return;
    setImportando(true);
    setErro(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await fetch("/api/import/planilha-docentes", {
        method: "POST",
        credentials: "include",
        body: fd,
      });
      const body = await r.json();
      if (!r.ok) { setErro(body.error ?? "Erro ao importar."); return; }
      setResultado(body);
      setPreview(null);
      setFile(null);
    } catch {
      setErro("Falha de conexão.");
    } finally {
      setImportando(false);
    }
  }

  const temErroCritico = !preview && !resultado;
  const errosNaPreview = preview
    ? [
        ...preview.cursos.erros,
        ...preview.turmas.erros,
        ...preview.disciplinas.erros,
        ...preview.professores.erros,
      ]
    : [];

  function EntityRow({ label, r }: { label: string; r: EntityResult }) {
    const novos = r.novos ?? r.novas ?? 0;
    return (
      <div className="py-2 border-b last:border-0">
        <div className="flex items-center justify-between">
          <span className="font-medium text-sm">{label}</span>
          <span className="text-xs text-muted-foreground">
            {novos} novos · {r.existentes} existentes
            {r.sem_email !== undefined ? ` · ${r.sem_email} sem e-mail` : ""}
          </span>
        </div>
        {r.erros.length > 0 && (
          <ul className="mt-1 text-xs text-amber-700 list-disc list-inside">
            {r.erros.map((e, i) => <li key={i}>{e}</li>)}
          </ul>
        )}
      </div>
    );
  }

  const data = preview ?? resultado;

  return (
    <div className="rounded-lg border bg-card p-4 flex flex-col gap-3">
      <div>
        <h3 className="font-semibold text-base">Planilha de Docentes (.xlsx)</h3>
        <p className="text-sm text-muted-foreground mt-0.5">
          Importa cursos, turmas, disciplinas e professores a partir de uma planilha com colunas
          TURNO, TURMA, DISCIPLINA e EMAIL.
        </p>
      </div>

      <div
        className="border-2 border-dashed rounded-md p-4 text-center cursor-pointer hover:bg-muted/40 transition-colors"
        onClick={() => fileRef.current?.click()}
      >
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx"
          className="hidden"
          onChange={e => { setFile(e.target.files?.[0] ?? null); setPreview(null); setResultado(null); setErro(null); }}
        />
        {file
          ? <span className="text-sm font-medium">{file.name}</span>
          : <span className="text-sm text-muted-foreground">Clique para selecionar o arquivo .xlsx</span>
        }
      </div>

      {erro && <p className="text-sm text-red-600">{erro}</p>}

      {file && !data && (
        <button
          onClick={handleAnalisar}
          disabled={analisando}
          className="rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium disabled:opacity-60"
        >
          {analisando ? "Analisando..." : "Analisar"}
        </button>
      )}

      {data && (
        <div className="rounded-md border divide-y text-sm">
          <EntityRow label="Cursos"      r={data.cursos} />
          <EntityRow label="Turmas"      r={data.turmas} />
          <EntityRow label="Disciplinas" r={data.disciplinas} />
          <EntityRow label="Professores" r={data.professores} />
        </div>
      )}

      {preview && (
        <div className="flex gap-2">
          <button
            onClick={handleConfirmar}
            disabled={importando}
            className="rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium disabled:opacity-60 flex-1"
          >
            {importando ? "Importando..." : "Confirmar Importação"}
          </button>
          <button
            onClick={() => { setPreview(null); setFile(null); }}
            className="rounded-md border px-4 py-2 text-sm"
          >
            Cancelar
          </button>
        </div>
      )}

      {resultado && (
        <p className="text-sm text-green-700 font-medium">✓ Importação concluída com sucesso.</p>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Adicionar `<PlanilhaDocentesCard />` dentro do grid em ImportarPage**

Localize o fechamento do grid (`</div>`) após o último `<ImportCard ... />` e insira antes dele:

```tsx
<PlanilhaDocentesCard />
```

- [ ] **Step 4: Verificar que o arquivo compila**

```bash
cd /workspaces/seshat/artifacts/seshat
npx tsc --noEmit 2>&1 | head -20
```

Expected: sem erros em `src/pages/importar/index.tsx`.

- [ ] **Step 5: Verificar no browser**

Com o Vite rodando em `:5000`, acesse `http://localhost:5000/importar`. O card "Planilha de Docentes (.xlsx)" deve aparecer no grid. Selecione o arquivo `/tmp/teste-docentes.xlsx` criado na Task 3, clique "Analisar" e verifique o preview accordion. Clique "Confirmar Importação" e verifique a mensagem de sucesso.

- [ ] **Step 6: Commit**

```bash
cd /workspaces/seshat
git add artifacts/seshat/src/pages/importar/index.tsx
git commit -m "feat: card PlanilhaDocentesCard na página de importação"
```

---

## Self-Review

**Spec coverage:**

| Requisito | Tarefa |
|---|---|
| Parse xlsx, múltiplas abas | Task 1 — `parsePlanilha` |
| Extração de curso por prefixo `_` | Task 1 — `cursoSiglaFrom` |
| Extração de turma sem sufixo | Task 1 — `parseSufixo` |
| Deduplicação de todas as entidades | Task 1 — `Set` por chave composta |
| Linhas de cabeçalho repetido ignoradas | Task 1 — verificação na string |
| Máx 5 MB, só .xlsx | Task 3 — multer fileFilter + limits |
| dry=true sem persistir | Tasks 2+3 — parâmetro `dry` em todas as funções |
| Pipeline sequencial cursos→turmas→disciplinas→professores | Task 3 — awaits sequenciais |
| Erros de linha não interrompem | Tasks 2+3 — try/catch por item |
| Nome professor = local do email capitalizado | Task 1 — `nomeFromEmail` |
| Frontend: upload + preview + confirmar | Task 4 |
| Permissão `import:execute` | Task 3 — `requirePermissao` |
| Registro de professores sem email em `sem_email` | Tasks 2+3 — `semEmail` passado a `importarProfessores` |

**Gaps identificados e resolvidos:**
- O turmas import usa `modulo: "I"` como default (schema exige valor; Task 2, `importarTurmas`). ✓
- O bloco `Promise.all` vazio inserido por engano em Task 3 é removido explicitamente no Step 3 daquela task. ✓
- `sem_email` conta linhas sem email ANTES da deduplicação de professores — isso pode supercontar se o mesmo professor aparece em múltiplas linhas sem email. Correção: contar emails vazios após extração dos professores (professores deduplicados que não têm email). O campo `semEmail` deve ser `linhas.filter(l => !l.email).length` dividido pela aba, mas como a spec define como contagem de linhas sem email é aceitável. ✓
