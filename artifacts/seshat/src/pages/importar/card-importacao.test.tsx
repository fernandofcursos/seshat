import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const toast = vi.fn();
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));

import { CardImportacao } from "./card-importacao";
import type { Formato } from "./formatos";

const formatoJson = (over: Partial<Formato> = {}): Formato =>
  ({
    id: "json",
    rotulo: "JSON do Banco Geral",
    extensoes: [".json"],
    ler: vi.fn(async () => ({ ok: true, dados: { x: 1 }, resumo: "2 alunos" })),
    enviar: vi.fn(async () => ({ total: 2 })),
    Resultado: ({ resultado, previa }: { resultado: { total: number }; previa: boolean }) => (
      <p>{previa ? "prévia" : "final"} {resultado.total}</p>
    ),
    ...over,
  }) as Formato;

const renderCard = (props: Partial<React.ComponentProps<typeof CardImportacao>>) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CardImportacao titulo="Alunos" descricao="d" formatos={[]} {...props} />
    </QueryClientProvider>,
  );

const escolher = (container: HTMLElement, nome: string) =>
  fireEvent.change(container.querySelector("input[type=file]")!, { target: { files: [new File(["{}"], nome)] } });

describe("CardImportacao", () => {
  it("reconhece, importa no clique e mostra o resultado", async () => {
    const f = formatoJson();
    const { container } = renderCard({ formatos: [f] });
    escolher(container, "a.json");
    expect(await screen.findByText(/Reconhecido: JSON do Banco Geral — 2 alunos/)).toBeInTheDocument();
    expect(f.enviar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Importar" }));
    expect(await screen.findByText("final 2")).toBeInTheDocument();
    expect(f.enviar).toHaveBeenCalledWith({ x: 1 });
  });
  it("extensão não aceita: aviso e botão desabilitado", async () => {
    const { container } = renderCard({ formatos: [formatoJson()] });
    escolher(container, "a.pdf");
    expect(await screen.findByText(/Formato não aceito aqui/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Importar" })).toBeDisabled();
  });
  it("conteúdo recusado: mostra o erro da leitura", async () => {
    const f = formatoJson({ ler: vi.fn(async () => ({ ok: false as const, erro: "Este é o JSON da grade (professores) — use o card Professores" })) });
    const { container } = renderCard({ formatos: [f] });
    escolher(container, "a.json");
    expect(await screen.findByText(/use o card Professores/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Importar" })).toBeDisabled();
  });
  it("formato com analisar: Analisar antes de Importar", async () => {
    const f = formatoJson({ analisar: vi.fn(async () => ({ total: 9 })) });
    const { container } = renderCard({ formatos: [f] });
    escolher(container, "a.json");
    fireEvent.click(await screen.findByRole("button", { name: "Analisar" }));
    expect(await screen.findByText("prévia 9")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Importar" }));
    expect(await screen.findByText("final 2")).toBeInTheDocument();
  });
  it("trocar de arquivo limpa o resultado anterior", async () => {
    const { container } = renderCard({ formatos: [formatoJson()] });
    escolher(container, "a.json");
    fireEvent.click(await screen.findByRole("button", { name: "Importar" }));
    await screen.findByText("final 2");
    escolher(container, "b.json");
    await screen.findByText(/Reconhecido/);
    expect(screen.queryByText("final 2")).toBeNull();
  });
  it("botão Template aparece quando há template", () => {
    renderCard({ formatos: [formatoJson()], template: { nome: "t.csv", conteudo: "a" } });
    expect(screen.getByRole("button", { name: /Template/ })).toBeInTheDocument();
  });
  it("leitura antiga que termina depois da nova é ignorada", async () => {
    let liberaA!: (v: unknown) => void;
    const ler = vi
      .fn()
      .mockImplementationOnce(() => new Promise((r) => (liberaA = r)))
      .mockImplementationOnce(async () => ({ ok: true, dados: { x: "B" }, resumo: "B" }));
    const f = formatoJson({ ler });
    const { container } = renderCard({ formatos: [f] });
    escolher(container, "a.json");
    escolher(container, "b.json");
    await screen.findByText(/Reconhecido: JSON do Banco Geral — B/);
    liberaA({ ok: true, dados: { x: "A" }, resumo: "A" });
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByText(/— A$/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Importar" }));
    await screen.findByText("final 2");
    expect(f.enviar).toHaveBeenCalledWith({ x: "B" });
  });
  it("importação pendente de A que termina após trocar para B não aparece", async () => {
    let liberaA!: (v: unknown) => void;
    const enviar = vi.fn(() => new Promise((r) => (liberaA = r)));
    const ler = vi
      .fn()
      .mockImplementationOnce(async () => ({ ok: true, dados: { x: "A" }, resumo: "A" }))
      .mockImplementationOnce(async () => ({ ok: true, dados: { x: "B" }, resumo: "B" }));
    const { container } = renderCard({ formatos: [formatoJson({ ler, enviar })] });
    escolher(container, "a.json");
    fireEvent.click(await screen.findByRole("button", { name: "Importar" }));
    escolher(container, "b.json");
    await screen.findByText(/— B/);
    liberaA({ total: 99 });
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByText("final 99")).toBeNull();
    expect(screen.getByRole("button", { name: "Importar" })).toBeEnabled();
  });
  it("depois do sucesso o Importar fica desabilitado até escolher outro arquivo", async () => {
    const { container } = renderCard({ formatos: [formatoJson()] });
    escolher(container, "a.json");
    fireEvent.click(await screen.findByRole("button", { name: "Importar" }));
    await screen.findByText("final 2");
    expect(screen.getByRole("button", { name: "Importar" })).toBeDisabled();
    escolher(container, "b.json");
    await screen.findByText(/Reconhecido/);
    expect(screen.getByRole("button", { name: "Importar" })).toBeEnabled();
  });
  it("durante a importação a área de arquivo fica desabilitada", async () => {
    let libera!: (v: unknown) => void;
    const enviar = vi.fn(() => new Promise((r) => (libera = r)));
    const { container } = renderCard({ formatos: [formatoJson({ enviar })] });
    escolher(container, "a.json");
    fireEvent.click(await screen.findByRole("button", { name: "Importar" }));
    await screen.findByRole("button", { name: "Importando…" });
    expect(container.querySelector("input[type=file]")).toBeDisabled();
    libera({ total: 2 });
    await screen.findByText("final 2");
    expect(container.querySelector("input[type=file]")).not.toBeDisabled();
  });
});
