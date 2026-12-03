/** Script de limpeza: argumentos, siglas dos JSONs e códigos de saída (repositório em memória). Dados fictícios. */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, writeFileSync, rmSync, symlinkSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decidirExecucaoDireta, executarCli, lerArgumentos, siglasDosJsons } from "../scripts/limpar-importacao-alunos.js";
import { criarRepositorioLimpezaMemoria } from "./helpers/repositorio-limpeza-memoria.js";

const ESCOLA = "11111111-2222-3333-4444-555555555555";
const base = ["--escola", ESCOLA, "--json", "a.json", "--ano", "2026", "--semestre", "2"];

describe("lerArgumentos", () => {
  it("lê o caso mínimo (simulação)", () => {
    expect(lerArgumentos(base)).toEqual({ escolaId: ESCOLA, jsons: ["a.json"], ano: 2026, semestre: 2, executar: false });
  });
  it("aceita vários --json e execução com código", () => {
    const a = lerArgumentos([...base, "--json", "b.json", "--executar", "--confirmar", "abcd1234"]);
    expect(a.jsons).toEqual(["a.json", "b.json"]);
    expect(a.executar).toBe(true);
    expect(a.confirmar).toBe("abcd1234");
  });
  it("exige --escola UUID, --json, --ano e --semestre 1 ou 2", () => {
    expect(() => lerArgumentos(["--json", "a.json", "--ano", "2026", "--semestre", "2"])).toThrow(/--escola/);
    expect(() => lerArgumentos(base.map((x) => (x === ESCOLA ? "nao-uuid" : x)))).toThrow(/UUID/);
    expect(() => lerArgumentos(["--escola", ESCOLA, "--ano", "2026", "--semestre", "2"])).toThrow(/--json/);
    expect(() => lerArgumentos(["--escola", ESCOLA, "--json", "a.json", "--semestre", "2"])).toThrow(/--ano/);
    expect(() => lerArgumentos(["--escola", ESCOLA, "--json", "a.json", "--ano", "2026"])).toThrow(/--semestre/);
    expect(() => lerArgumentos(base.map((x) => (x === "2" ? "3" : x)))).toThrow(/1 ou 2/);
    expect(() => lerArgumentos(base.map((x) => (x === "2026" ? "20x6" : x)))).toThrow(/inteiro/);
  });
  it("--executar exige --confirmar e argumento desconhecido falha", () => {
    expect(() => lerArgumentos([...base, "--executar"])).toThrow(/--confirmar/);
    expect(() => lerArgumentos([...base, "--foo"])).toThrow(/desconhecido/);
  });
});

describe("siglasDosJsons", () => {
  let dir: string;
  beforeAll(() => { dir = mkdtempSync(join(tmpdir(), "limpeza-cli-")); });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const escrever = (nome: string, obj: unknown) => { const c = join(dir, nome); writeFileSync(c, JSON.stringify(obj)); return c; };

  it("une as siglas de dois arquivos sem repetir (sem diferenciar maiúsculas)", () => {
    const a = escrever("a.json", { versao: 1, turmas: [{ sigla: "TDS_A_Mód_1_Matutino" }, { sigla: "ADM_B" }], estudantes: [] });
    const b = escrever("b.json", { versao: 1, turmas: [{ sigla: "tds_a_mód_1_matutino" }, { sigla: "ENF_C" }], estudantes: [] });
    expect(siglasDosJsons([a, b])).toEqual(["TDS_A_Mód_1_Matutino", "ADM_B", "ENF_C"]);
  });
  it("falha de forma clara em arquivo ilegível ou fora do contrato", () => {
    const ruim = escrever("ruim.json", { versao: 2 });
    expect(() => siglasDosJsons([ruim])).toThrow(/contrato v1/);
    expect(() => siglasDosJsons([join(dir, "nao-existe.json")])).toThrow(/ler o JSON/);
  });
});

describe("executarCli (códigos de saída)", () => {
  let dir: string;
  let json: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "limpeza-cli-"));
    json = join(dir, "a.json");
    writeFileSync(json, JSON.stringify({ versao: 1, turmas: [{ sigla: "TDS_A" }], estudantes: [] }));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const args = () => ["--escola", ESCOLA, "--json", json, "--ano", "2026", "--semestre", "2"];

  function rodar(argv: string[], repo = criarRepositorioLimpezaMemoria()) {
    const out: string[] = []; const err: string[] = [];
    return executarCli(argv, () => repo, (t) => out.push(t), (t) => err.push(t)).then((codigo) => ({ codigo, out, err }));
  }

  it("simulação sem bloqueio sai 0 com JSON só de contagens", async () => {
    const r = await rodar(args());
    expect(r.codigo).toBe(0);
    const j = JSON.parse(r.out[0]);
    expect(Object.keys(j)).toEqual(expect.arrayContaining(["contagens", "bloqueios", "turmasMantidas", "cursosSemTurma", "codigo"]));
  });
  it("simulação com bloqueio sai 2", async () => {
    const repo = criarRepositorioLimpezaMemoria();
    repo.dados.turmas.push({ id: "t1", sigla: "TDS_A", cursoId: "c", ativo: true, deletadoEm: null });
    repo.dados.cursos.push({ id: "c", nome: "Curso Fictício", sigla: "CF" });
    repo.dados.avisos.push({ id: "av1", turmaId: "t1" });
    const r = await rodar(args(), repo);
    expect(r.codigo).toBe(2);
    expect(JSON.parse(r.out[0]).bloqueios.length).toBeGreaterThan(0);
  });
  it("execução com código errado sai 3; com o certo sai 0", async () => {
    const errado = await rodar([...args(), "--executar", "--confirmar", "00000000"]);
    expect(errado.codigo).toBe(3);
    const sim = await rodar(args());
    const codigo = JSON.parse(sim.out[0]).codigo as string;
    const ok = await rodar([...args(), "--executar", "--confirmar", codigo]);
    expect(ok.codigo).toBe(0);
    expect(JSON.parse(ok.out[0]).modo).toBe("execucao");
    expect(JSON.parse(sim.out[0]).modo).toBe("simulacao");
  });
  it("argumento inválido sai 1 com mensagem em stderr", async () => {
    const r = await rodar(["--escola", "x"]);
    expect(r.codigo).toBe(1);
    expect(r.err.length).toBe(1);
  });
});

describe("decidirExecucaoDireta (guarda de execução direta)", () => {
  let dir: string;
  let script: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "limpeza-guarda-"));
    mkdirSync(join(dir, "real"));
    mkdirSync(join(dir, "outra"));
    script = join(dir, "real", "limpar-importacao-alunos.ts");
    writeFileSync(script, "// fictício");
    writeFileSync(join(dir, "outra", "limpar-importacao-alunos.ts"), "// cópia fictícia");
    writeFileSync(join(dir, "real", "vitest.mjs"), "// fictício");
    symlinkSync(join(dir, "real"), join(dir, "link"));
    symlinkSync(script, join(dir, "atalho.ts"));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("executa pelo próprio caminho e através de link simbólico (pasta ou arquivo)", () => {
    expect(decidirExecucaoDireta(script, script)).toBe("executar");
    expect(decidirExecucaoDireta(join(dir, "link", "limpar-importacao-alunos.ts"), script)).toBe("executar");
    expect(decidirExecucaoDireta(join(dir, "atalho.ts"), script)).toBe("executar");
    expect(decidirExecucaoDireta(join(dir, "real", "..", "real", "limpar-importacao-alunos.ts"), script)).toBe("executar");
  });

  it("ignora quando importado por outro programa (ex.: vitest) ou sem argv[1]", () => {
    expect(decidirExecucaoDireta(join(dir, "real", "vitest.mjs"), script)).toBe("ignorar");
    expect(decidirExecucaoDireta(undefined, script)).toBe("ignorar");
  });

  it("dá erro quando argv[1] tem o nome do script mas não é este arquivo (em vez de sair 0 calado)", () => {
    expect(decidirExecucaoDireta(join(dir, "outra", "limpar-importacao-alunos.ts"), script)).toBe("erro");
    expect(decidirExecucaoDireta(join(dir, "nao-existe", "limpar-importacao-alunos.ts"), script)).toBe("erro");
    expect(decidirExecucaoDireta(join(dir, "outra", "limpar-importacao-alunos.js"), script)).toBe("erro");
  });
});
