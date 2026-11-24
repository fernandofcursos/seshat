/**
 * Schema da importação de professores e grade (JSON v1): tabelas novas, professor no horário e migração SQL.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import path from "path";

const raiz = path.resolve(__dirname, "../../../..");
const ler = (p: string) => readFileSync(path.resolve(raiz, p), "utf8");
const SQL = ler("scripts/migrate-importar-professores-seshat.sql");
const SERVIDORES = ler("lib/db/src/schema/servidores.ts");
const HORARIOS = ler("lib/db/src/schema/horarios.ts");

describe("schema da importação de professores", () => {
  it("servidores: chave única por escola, índices de nome e e-mail, usuário único", () => {
    expect(SERVIDORES).toMatch(/uniqueIndex\("uq_servidores_chave"\)\.on\(t\.escolaId, t\.chaveHash\)/);
    expect(SERVIDORES).toMatch(/index\("idx_servidores_nome_hash"\)/);
    expect(SERVIDORES).toMatch(/index\("idx_servidores_email_hash"\)/);
    expect(SERVIDORES).toMatch(/usuarioId:\s+uuid\("usuario_id"\)\.unique\(\)/);
  });

  it("servidores.ts declara vínculos e jornada", () => {
    expect(SERVIDORES).toContain('pgTable("servidor_vinculos"');
    expect(SERVIDORES).toContain('pgTable("servidor_jornada"');
    expect(SERVIDORES).toMatch(/uniqueIndex\("uq_servidor_vinculo"\)/);
  });

  it("horário tem o professor na constraint única, com NULLS NOT DISTINCT", () => {
    expect(HORARIOS).toMatch(
      /unique\("uq_slot_turma"\)\.on\(t\.turmaId, t\.diaSemana, t\.horaInicio, t\.ano, t\.semestre, t\.servidorId\)\.nullsNotDistinct\(\)/,
    );
    expect(HORARIOS).toMatch(/servidorId:\s+uuid\("servidor_id"\)/);
  });

  it.each(["disciplinas", "disciplina-ofertas", "usuario-disciplinas", "horarios", "usuarios-roles"])(
    "%s declara escola_id no Drizzle", (arquivo) => {
      expect(ler(`lib/db/src/schema/${arquivo}.ts`)).toMatch(/escolaId: +uuid\("escola_id"\)/);
    },
  );

  it.each(["servidores", "servidor_vinculos", "servidor_jornada"])("migração cria %s com RLS", (tabela) => {
    expect(SQL).toMatch(new RegExp(`CREATE TABLE IF NOT EXISTS ${tabela}\\b`));
    expect(SQL).toContain(`'${tabela}'`);
  });

  it("migração habilita RLS com tenant_isolation", () => {
    expect(SQL).toMatch(/ENABLE ROW LEVEL SECURITY/);
    expect(SQL).toMatch(/FORCE ROW LEVEL SECURITY/);
    expect(SQL).toMatch(/CREATE POLICY tenant_isolation/);
  });

  it("migração troca o índice único do horário", () => {
    expect(SQL).toMatch(/ADD COLUMN IF NOT EXISTS servidor_id/);
    expect(SQL).toMatch(/DROP INDEX IF EXISTS uq_slot_turma/);
    expect(SQL).toMatch(/ADD CONSTRAINT uq_slot_turma\s+UNIQUE NULLS NOT DISTINCT \(turma_id, dia_semana, hora_inicio, ano, semestre, servidor_id\)/);
  });

  it.each(["disciplinas", "disciplina_ofertas", "usuario_disciplinas", "horarios_aulas", "usuarios_roles"])(
    "migração garante escola_id em %s", (tabela) => {
      expect(SQL).toMatch(new RegExp(`ALTER TABLE ${tabela} ADD COLUMN IF NOT EXISTS escola_id`));
    },
  );
});
