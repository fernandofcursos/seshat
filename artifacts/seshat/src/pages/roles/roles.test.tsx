import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import RolesPage from "./index";

const auth = vi.hoisted(() => ({ perms: [] as string[] }));

vi.mock("@/contexts/auth", () => ({
  useHasPermission: (p: string) => auth.perms.includes(p),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));

const idle = { mutate: vi.fn(), isPending: false };
vi.mock("@workspace/api-client-react", () => ({
  useListRoles: () => ({
    data: [{
      id: "r1", nome: "secretaria", descricao: null, ativo: true,
      permissoes: ["estudantes:read"], criadoEm: "", atualizadoEm: "",
    }],
    isLoading: false, isError: false,
  }),
  useListPermissoes: () => ({
    data: [{ id: "p1", recurso: "estudantes", acao: "read", chave: "estudantes:read" }],
  }),
  useCreateRole: () => idle,
  useUpdateRole: () => idle,
  useDeleteRole: () => idle,
  useSetRolePermissoes: () => idle,
  getListRolesQueryKey: () => ["roles"],
  ApiError: class extends Error {},
}));

const AVISO = "As alterações valem só para a sua escola.";

async function abrirModal() {
  render(<RolesPage />);
  await userEvent.click(screen.getByTitle("Permissões"));
  await screen.findByText(/Permissões — secretaria/);
}

describe("RolesPage — escopo por escola", () => {
  beforeEach(() => { auth.perms = []; });

  it("mostra o aviso de escopo para quem não é super admin", async () => {
    await abrirModal();
    expect(screen.getByText(AVISO)).toBeInTheDocument();
  });

  it("não mostra para o super admin", async () => {
    auth.perms = ["admin-escolas:manage"];
    await abrirModal();
    expect(screen.queryByText(AVISO)).not.toBeInTheDocument();
  });
});
