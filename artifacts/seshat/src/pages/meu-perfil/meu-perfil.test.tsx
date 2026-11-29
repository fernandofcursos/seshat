import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({
  toast: vi.fn(),
  mutate: vi.fn(),
  isPending: false,
}));

vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock("@/contexts/auth", () => ({ useAuth: () => ({ user: { id: "u1", nome: "Maria" }, refetch: vi.fn() }) }));
vi.mock("@/components/camera-capture", () => ({
  CameraCapture: (p: { onCapture: (b: string) => void; onCancel?: () => void; initialImage?: string | null; aspectRatio?: string }) => (
    <div data-testid="camera" data-aspect={p.aspectRatio} data-inicial={p.initialImage ?? ""}>
      <button type="button" onClick={() => p.onCapture("data:image/jpeg;base64,FOTO")}>capturar</button>
      <button type="button" onClick={() => p.onCancel?.()}>cancelar</button>
    </div>
  ),
}));
vi.mock("@workspace/api-client-react", () => ({
  useUploadFotoUsuario: () => ({ mutate: mocks.mutate, isPending: mocks.isPending }),
}));

import MeuPerfilPage from "./index";

const AJUDA = "Seu e-mail ainda não foi cadastrado. Informe-o para receber avisos e recuperar a senha.";
const chamadas: { url: string; init?: RequestInit }[] = [];

function responder(perfil: Record<string, unknown>) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    chamadas.push({ url, init });
    return new Response(JSON.stringify(perfil), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
}

function renderPagina() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MeuPerfilPage /></QueryClientProvider>);
}

describe("MeuPerfilPage — e-mail pendente", () => {
  beforeEach(() => { chamadas.length = 0; });
  afterEach(() => vi.unstubAllGlobals());

  it("pendente: campo de e-mail vazio e ajuda visível, ligada ao campo", async () => {
    responder({ id: "u1", nome: "Maria", email: "", emailPendente: true, dataNascimento: null, fotoUrl: null });
    renderPagina();
    const ajuda = await screen.findByText(AJUDA);
    const campo = screen.getByLabelText(/E-mail/);
    expect(campo).toHaveValue("");
    expect(campo).toHaveAttribute("aria-describedby", ajuda.id);
  });

  it("não pendente: mostra o e-mail e não mostra a ajuda", async () => {
    responder({ id: "u1", nome: "Maria", email: "maria@ex.com", emailPendente: false, dataNascimento: null, fotoUrl: null });
    renderPagina();
    await waitFor(() => expect(screen.getByLabelText(/E-mail/)).toHaveValue("maria@ex.com"));
    expect(screen.queryByText(AJUDA)).toBeNull();
  });

  it("pendente: informar o e-mail real envia email no PUT", async () => {
    responder({ id: "u1", nome: "Maria", email: "", emailPendente: true, dataNascimento: null, fotoUrl: null });
    renderPagina();
    await screen.findByText(AJUDA);
    fireEvent.change(screen.getByLabelText(/E-mail/), { target: { value: "maria@ex.com" } });
    fireEvent.click(screen.getByRole("button", { name: /Salvar/ }));
    await waitFor(() => expect(chamadas.some((c) => c.init?.method === "PUT")).toBe(true));
    const put = chamadas.find((c) => c.init?.method === "PUT")!;
    expect(JSON.parse(put.init!.body as string)).toEqual({ email: "maria@ex.com" });
  });
});

const MSG_MENOR = "Estudantes menores de 18 anos não podem alterar a foto.";
const PERFIL = { id: "u1", nome: "Maria", email: "maria@ex.com", emailPendente: false, dataNascimento: null, fotoUrl: "/api/fotos/f1" };

describe("MeuPerfilPage — foto de perfil", () => {
  beforeEach(() => { chamadas.length = 0; mocks.toast.mockReset(); mocks.mutate.mockReset(); });
  afterEach(() => vi.unstubAllGlobals());

  it("podeAlterarFoto true → botão Alterar foto, sem o aviso", async () => {
    responder({ ...PERFIL, podeAlterarFoto: true });
    renderPagina();
    expect(await screen.findByRole("button", { name: "Alterar foto" })).toBeInTheDocument();
    expect(screen.queryByText(MSG_MENOR)).toBeNull();
    expect(screen.queryByText("A foto de perfil é definida pelo administrador.")).toBeNull();
  });

  it("podeAlterarFoto ausente → botão Alterar foto", async () => {
    responder(PERFIL);
    renderPagina();
    expect(await screen.findByRole("button", { name: "Alterar foto" })).toBeInTheDocument();
  });

  it("podeAlterarFoto false → sem botão e com o aviso de menor", async () => {
    responder({ ...PERFIL, podeAlterarFoto: false });
    renderPagina();
    expect(await screen.findByText(MSG_MENOR)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Alterar foto" })).toBeNull();
    expect(screen.queryByText("A foto de perfil é definida pelo administrador.")).toBeNull();
  });

  it("abre o diálogo com a câmera 1/1 e a foto atual", async () => {
    responder({ ...PERFIL, podeAlterarFoto: true });
    renderPagina();
    fireEvent.click(await screen.findByRole("button", { name: "Alterar foto" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    const camera = screen.getByTestId("camera");
    expect(camera).toHaveAttribute("data-aspect", "1/1");
    expect(camera).toHaveAttribute("data-inicial", "/api/fotos/f1");
  });

  it("captura envia o upload com o id e o base64; sucesso → toast, invalida o perfil e fecha", async () => {
    responder({ ...PERFIL, podeAlterarFoto: true });
    renderPagina();
    fireEvent.click(await screen.findByRole("button", { name: "Alterar foto" }));
    fireEvent.click(await screen.findByRole("button", { name: "capturar" }));
    expect(mocks.mutate).toHaveBeenCalledTimes(1);
    const [vars, opts] = mocks.mutate.mock.calls[0] as [unknown, { onSuccess: () => void; onError: (e: unknown) => void }];
    expect(vars).toEqual({ id: "u1", data: { fotoBase64: "data:image/jpeg;base64,FOTO" } });
    const getsAntes = chamadas.length;
    opts.onSuccess();
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Foto atualizada" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(chamadas.length).toBeGreaterThan(getsAntes)); // perfil buscado de novo
  });

  it("erro → toast destrutivo com a mensagem da API e o diálogo segue aberto", async () => {
    responder({ ...PERFIL, podeAlterarFoto: true });
    renderPagina();
    fireEvent.click(await screen.findByRole("button", { name: "Alterar foto" }));
    fireEvent.click(await screen.findByRole("button", { name: "capturar" }));
    const [, opts] = mocks.mutate.mock.calls[0] as [unknown, { onError: (e: unknown) => void }];
    opts.onError({ data: { error: MSG_MENOR } });
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive", description: MSG_MENOR }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("erro sem mensagem da API → toast destrutivo genérico", async () => {
    responder({ ...PERFIL, podeAlterarFoto: true });
    renderPagina();
    fireEvent.click(await screen.findByRole("button", { name: "Alterar foto" }));
    fireEvent.click(await screen.findByRole("button", { name: "capturar" }));
    const [, opts] = mocks.mutate.mock.calls[0] as [unknown, { onError: (e: unknown) => void }];
    opts.onError(new Error("falha"));
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive", title: "Erro ao salvar foto" }));
  });

  it("upload em andamento (isPending) → nova captura é ignorada", async () => {
    mocks.isPending = true;
    try {
      responder({ ...PERFIL, podeAlterarFoto: true });
      renderPagina();
      fireEvent.click(await screen.findByRole("button", { name: "Alterar foto" }));
      fireEvent.click(await screen.findByRole("button", { name: "capturar" }));
      expect(mocks.mutate).not.toHaveBeenCalled();
    } finally {
      mocks.isPending = false;
    }
  });

  it("duas capturas seguidas antes da resposta → um só upload; depois da resposta, libera de novo", async () => {
    responder({ ...PERFIL, podeAlterarFoto: true });
    renderPagina();
    fireEvent.click(await screen.findByRole("button", { name: "Alterar foto" }));
    const capturar = await screen.findByRole("button", { name: "capturar" });
    fireEvent.click(capturar);
    fireEvent.click(capturar);
    expect(mocks.mutate).toHaveBeenCalledTimes(1);
    const [, opts] = mocks.mutate.mock.calls[0] as [unknown, { onError: (e: unknown) => void; onSettled: () => void }];
    opts.onError(new Error("falha"));
    opts.onSettled();
    fireEvent.click(capturar);
    expect(mocks.mutate).toHaveBeenCalledTimes(2);
  });

  it("cancelar fecha o diálogo sem enviar", async () => {
    responder({ ...PERFIL, podeAlterarFoto: true });
    renderPagina();
    fireEvent.click(await screen.findByRole("button", { name: "Alterar foto" }));
    fireEvent.click(await screen.findByRole("button", { name: "cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mocks.mutate).not.toHaveBeenCalled();
  });
});
