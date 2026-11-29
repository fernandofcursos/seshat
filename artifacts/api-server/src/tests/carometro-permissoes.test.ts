/**
 * Estudante e pai/responsável não acessam o carômetro: o seed não concede carometro:view
 * e a migração remove o vínculo de bancos já semeados.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import path from "path";

const raiz = path.resolve(__dirname, "../../../..");
const ler = (p: string) => readFileSync(path.resolve(raiz, p), "utf8");
const SEED = ler("artifacts/api-server/src/scripts/seed-admin.ts");
const SQL = ler("scripts/migrate-carometro-escopo.sql");

/** Bloco de permissões de um papel em ROLES_PADRAO. */
function permissoesDoPapel(papel: string): string {
  const ini = SEED.indexOf(`nome: "${papel}"`);
  expect(ini, `papel ${papel} no seed`).toBeGreaterThan(-1);
  const prox = SEED.indexOf("nome:", ini + 10);
  return SEED.slice(ini, prox === -1 ? undefined : prox);
}

describe("seed: papéis sem acesso ao carômetro", () => {
  it.each(["estudante", "pai_responsavel"])("%s não recebe carometro:view", (papel) => {
    expect(permissoesDoPapel(papel)).not.toMatch(/recurso: "carometro"/);
  });

  it("os demais papéis de equipe seguem com carometro:view", () => {
    for (const papel of ["coordenador", "professor", "secretaria", "equipe_gestora", "soe", "aee"]) {
      expect(permissoesDoPapel(papel), papel).toMatch(/recurso: "carometro"/);
    }
  });

  it("a descrição do estudante não promete mais um carômetro próprio", () => {
    expect(permissoesDoPapel("estudante")).not.toMatch(/próprio carômetro/);
  });
});

describe("migração migrate-carometro-escopo.sql", () => {
  it("remove carometro:view só de estudante e pai_responsavel, de forma idempotente", () => {
    const sql = SQL.replace(/--.*$/gm, "");
    expect(sql).toMatch(/DELETE FROM roles_permissoes/);
    expect(sql).toMatch(/r\.nome IN \('estudante', ?'pai_responsavel'\)/);
    expect(sql).toMatch(/p\.recurso = 'carometro' AND p\.acao = 'view'/);
    expect(sql).not.toMatch(/DROP|TRUNCATE|DELETE FROM (usuarios|roles|permissoes)\b/i);
    expect(sql).toMatch(/BEGIN;[\s\S]*COMMIT;/);
  });
});
