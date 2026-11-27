import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { AreaArquivo } from "./area-arquivo";

const arquivo = (nome = "a.json") => new File(["{}"], nome, { type: "application/json" });

describe("AreaArquivo", () => {
  it("input nativo dentro de label, sem display:none", () => {
    const { container } = render(<AreaArquivo aceita={[".json"]} nome={null} onArquivo={vi.fn()} />);
    const input = container.querySelector("label input[type=file]") as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input.className).toContain("sr-only");
    expect(input.accept).toBe(".json");
  });
  it("escolher pelo input chama onArquivo", () => {
    const onArquivo = vi.fn();
    const { container } = render(<AreaArquivo aceita={[".json"]} nome={null} onArquivo={onArquivo} />);
    const input = container.querySelector("input[type=file]")!;
    fireEvent.change(input, { target: { files: [arquivo()] } });
    expect(onArquivo).toHaveBeenCalledWith(expect.objectContaining({ name: "a.json" }));
  });
  it("soltar arquivo chama onArquivo; dragover realça", () => {
    const onArquivo = vi.fn();
    render(<AreaArquivo aceita={[".json"]} nome={null} onArquivo={onArquivo} />);
    const zona = screen.getByText(/Arraste o arquivo aqui/).closest("label")!;
    fireEvent.dragOver(zona, { dataTransfer: { files: [arquivo()], types: ["Files"] } });
    expect(zona.dataset.arrastando).toBe("true");
    fireEvent.drop(zona, { dataTransfer: { files: [arquivo()], types: ["Files"] } });
    expect(onArquivo).toHaveBeenCalledTimes(1);
    expect(zona.dataset.arrastando).toBe("false");
  });
  it("vários arquivos: usa o primeiro e avisa", () => {
    const onArquivo = vi.fn(); const onAviso = vi.fn();
    render(<AreaArquivo aceita={[".json"]} nome={null} onArquivo={onArquivo} onAviso={onAviso} />);
    const zona = screen.getByText(/Arraste o arquivo aqui/).closest("label")!;
    fireEvent.drop(zona, { dataTransfer: { files: [arquivo("1.json"), arquivo("2.json")], types: ["Files"] } });
    expect(onArquivo).toHaveBeenCalledWith(expect.objectContaining({ name: "1.json" }));
    expect(onAviso).toHaveBeenCalledWith("Solte um arquivo por vez — usei o primeiro");
  });
  it("soltar sem arquivo é ignorado", () => {
    const onArquivo = vi.fn();
    render(<AreaArquivo aceita={[".json"]} nome={null} onArquivo={onArquivo} />);
    const zona = screen.getByText(/Arraste o arquivo aqui/).closest("label")!;
    fireEvent.drop(zona, { dataTransfer: { files: [], types: ["text/plain"] } });
    expect(onArquivo).not.toHaveBeenCalled();
  });
  it("mostra o nome do arquivo escolhido", () => {
    render(<AreaArquivo aceita={[".json"]} nome="base.json" onArquivo={vi.fn()} />);
    expect(screen.getByText("base.json")).toBeInTheDocument();
  });
  it("desabilitada: input desabilitado e change/drop não chamam onArquivo", () => {
    const onArquivo = vi.fn();
    const { container } = render(<AreaArquivo aceita={[".json"]} nome={null} onArquivo={onArquivo} desabilitada />);
    const input = container.querySelector("input[type=file]") as HTMLInputElement;
    expect(input).toBeDisabled();
    const zona = screen.getByText(/Arraste o arquivo aqui/).closest("label")!;
    expect(zona).toHaveAttribute("aria-disabled", "true");
    fireEvent.change(input, { target: { files: [arquivo()] } });
    fireEvent.drop(zona, { dataTransfer: { files: [arquivo()], types: ["Files"] } });
    expect(onArquivo).not.toHaveBeenCalled();
  });
});
