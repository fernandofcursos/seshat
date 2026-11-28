import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { CarrosselCarometro } from "./carrossel-carometro";

const itens = [
  { id: "1", nome: "Ana Lima", fotoUrl: null, linhas: ["TDS_A · Matutino · TDS", "Registro BG-1"] },
  { id: "2", nome: "Bia Reis", fotoUrl: "/b.jpg", linhas: [] },
  { id: "3", nome: "Caio Melo", fotoUrl: null, linhas: [] },
];
const abrir = (p = {}) => render(<CarrosselCarometro itens={itens} titulo="TDS_A" aberto onFechar={vi.fn()} {...p} />);
const tecla = (key: string) => fireEvent.keyDown(document, { key });

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  document.documentElement.requestFullscreen = vi.fn(async () => {});
  document.exitFullscreen = vi.fn(async () => {});
  Object.defineProperty(document, "fullscreenElement", { value: null, configurable: true });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("CarrosselCarometro", () => {
  it("mostra o atual: nome, linhas, contador; sem foto mostra iniciais", () => {
    abrir();
    expect(screen.getByRole("heading", { name: "Ana Lima" })).toBeInTheDocument();
    expect(screen.getByText("TDS_A · Matutino · TDS")).toBeInTheDocument();
    expect(screen.getByText("1 / 3")).toBeInTheDocument();
    expect(screen.getByText("AL")).toBeInTheDocument();
  });
  it("setas, PageDown/PageUp navegam e dão a volta", () => {
    abrir();
    tecla("ArrowLeft"); expect(screen.getByText("3 / 3")).toBeInTheDocument();
    tecla("ArrowRight"); tecla("PageDown"); expect(screen.getByText("2 / 3")).toBeInTheDocument();
    tecla("PageUp"); expect(screen.getByText("1 / 3")).toBeInTheDocument();
  });
  it("Espaço liga o automático; avança a cada N s; navegar reinicia a contagem", () => {
    abrir();
    tecla(" ");
    act(() => vi.advanceTimersByTime(5000)); expect(screen.getByText("2 / 3")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(4000)); tecla("ArrowRight"); // vai p/ 3 e reinicia
    act(() => vi.advanceTimersByTime(4000)); expect(screen.getByText("3 / 3")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1000)); expect(screen.getByText("1 / 3")).toBeInTheDocument();
    tecla(" "); act(() => vi.advanceTimersByTime(10000)); expect(screen.getByText("1 / 3")).toBeInTheDocument();
  });
  it("tempo livre: aceita 2, ignora 0 e texto, lembra no localStorage", () => {
    abrir();
    const campo = screen.getByLabelText("Segundos por pessoa");
    fireEvent.change(campo, { target: { value: "2" } });
    expect(localStorage.getItem("seshat:carrossel:segundos")).toBe("2");
    fireEvent.change(campo, { target: { value: "0" } }); fireEvent.blur(campo);
    expect((campo as HTMLInputElement).value).toBe("2");
    tecla(" "); act(() => vi.advanceTimersByTime(2000)); expect(screen.getByText("2 / 3")).toBeInTheDocument();
  });
  it("Esc e ✕ fecham; tela cheia é pedida ao abrir e liberada ao fechar", () => {
    const onFechar = vi.fn();
    abrir({ onFechar });
    expect(document.documentElement.requestFullscreen).toHaveBeenCalled();
    tecla("Escape"); expect(onFechar).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Fechar carrossel" })); expect(onFechar).toHaveBeenCalledTimes(2);
  });
  it("sair da tela cheia pelo navegador fecha", () => {
    const onFechar = vi.fn();
    abrir({ onFechar });
    Object.defineProperty(document, "fullscreenElement", { value: document.documentElement, configurable: true });
    fireEvent(document, new Event("fullscreenchange"));
    expect(onFechar).not.toHaveBeenCalled();
    Object.defineProperty(document, "fullscreenElement", { value: null, configurable: true });
    fireEvent(document, new Event("fullscreenchange"));
    expect(onFechar).toHaveBeenCalled();
  });
  it("bloqueado: teclas inativas e automático pausa", () => {
    const { rerender } = abrir();
    tecla(" ");
    rerender(<CarrosselCarometro itens={itens} titulo="TDS_A" aberto onFechar={vi.fn()} bloqueado />);
    act(() => vi.advanceTimersByTime(10000)); tecla("ArrowRight");
    expect(screen.getByText("1 / 3")).toBeInTheDocument();
  });
  it("deslizar: arrastar 80 px para a esquerda avança", () => {
    abrir();
    const palco = screen.getByTestId("carrossel-palco");
    fireEvent.pointerDown(palco, { clientX: 300 }); fireEvent.pointerUp(palco, { clientX: 220 });
    expect(screen.getByText("2 / 3")).toBeInTheDocument();
  });
  it("lista com 1 item e lista que encolhe", () => {
    const { rerender } = render(<CarrosselCarometro itens={itens} titulo="T" aberto onFechar={vi.fn()} indiceInicial={2} />);
    rerender(<CarrosselCarometro itens={itens.slice(0, 1)} titulo="T" aberto onFechar={vi.fn()} indiceInicial={2} />);
    expect(screen.getByText("1 / 1")).toBeInTheDocument();
    tecla("ArrowRight"); expect(screen.getByRole("heading", { name: "Ana Lima" })).toBeInTheDocument();
  });
  it("foto com erro vira iniciais; extra é renderizado", () => {
    render(<CarrosselCarometro itens={[itens[1]]} titulo="T" aberto onFechar={vi.fn()} extra={(i) => <p>extra {i.id}</p>} />);
    fireEvent.error(screen.getByRole("img", { name: "Bia Reis" }));
    expect(screen.getByText("BR")).toBeInTheDocument();
    expect(screen.getByText("extra 2")).toBeInTheDocument();
  });
  it("fechado não renderiza", () => {
    render(<CarrosselCarometro itens={itens} titulo="T" aberto={false} onFechar={vi.fn()} />);
    expect(screen.queryByText("1 / 3")).toBeNull();
  });
  it("Tab e Shift+Tab circulam dentro do diálogo", () => {
    abrir();
    const primeiro = screen.getByRole("button", { name: "Iniciar automático" });
    const ultimo = screen.getByRole("button", { name: "Próximo" });
    ultimo.focus();
    expect(fireEvent.keyDown(document, { key: "Tab" })).toBe(false);
    expect(primeiro).toHaveFocus();
    expect(fireEvent.keyDown(document, { key: "Tab", shiftKey: true })).toBe(false);
    expect(ultimo).toHaveFocus();
  });
  it("bloqueado: Tab não é interceptado", () => {
    abrir({ bloqueado: true });
    screen.getByRole("button", { name: "Próximo" }).focus();
    expect(fireEvent.keyDown(document, { key: "Tab" })).toBe(true);
  });
  it("reabrir volta ao início, com o automático desligado", () => {
    const { rerender } = abrir();
    tecla("ArrowRight"); tecla("ArrowRight"); tecla(" ");
    expect(screen.getByText("3 / 3")).toBeInTheDocument();
    rerender(<CarrosselCarometro itens={itens} titulo="TDS_A" aberto={false} onFechar={vi.fn()} />);
    rerender(<CarrosselCarometro itens={itens} titulo="TDS_A" aberto onFechar={vi.fn()} />);
    expect(screen.getByText("1 / 3")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(10000));
    expect(screen.getByText("1 / 3")).toBeInTheDocument();
  });
  it("setas não navegam com o foco no campo de segundos", () => {
    abrir();
    const campo = screen.getByLabelText("Segundos por pessoa");
    campo.focus();
    fireEvent.keyDown(campo, { key: "ArrowRight" });
    expect(screen.getByText("1 / 3")).toBeInTheDocument();
  });
});
