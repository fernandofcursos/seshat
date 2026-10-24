import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { Plus, Pencil, PowerOff } from "lucide-react";

type Categoria = {
  id: string;
  nome: string;
  descricao?: string;
  ativo: boolean;
};

type Item = {
  id: string;
  nome: string;
  categoriaId?: string;
  categoriaNome?: string;
  descricao?: string;
  unidadeMedida: string;
  tipo: "consumivel" | "emprestavel";
  prazoPadraoDias?: number;
  estoqueMinimo?: number;
  pontoReposicao?: number;
  controlaLote?: boolean;
  ativo: boolean;
  quantidadeFisica?: number;
  quantidadeReservada?: number;
  quantidadeDisponivel?: number;
};

function CategoriaDialog({
  open,
  onOpenChange,
  categoria,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  categoria?: Categoria;
}) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [nome, setNome] = useState(categoria?.nome ?? "");
  const [descricao, setDescricao] = useState(categoria?.descricao ?? "");

  const mutation = useMutation({
    mutationFn: () => {
      if (categoria) {
        return customFetch<Categoria>(`/api/almoxarifado/categorias/${categoria.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nome, descricao }),
        });
      }
      return customFetch<Categoria>("/api/almoxarifado/categorias", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome, descricao, ativo: true }),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["almox-categorias"] });
      toast({ title: categoria ? "Categoria atualizada" : "Categoria criada" });
      onOpenChange(false);
    },
    onError: () => toast({ title: "Erro ao salvar categoria", variant: "destructive" }),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{categoria ? "Editar Categoria" : "Nova Categoria"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label>Nome</Label>
            <Input value={nome} onChange={(e) => setNome(e.target.value)} />
          </div>
          <div>
            <Label>Descrição</Label>
            <Textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={3} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={() => mutation.mutate()} disabled={!nome || mutation.isPending}>
            {mutation.isPending ? "Salvando…" : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ItemDialog({
  open,
  onOpenChange,
  item,
  categorias,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  item?: Item;
  categorias: Categoria[];
}) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [nome, setNome] = useState(item?.nome ?? "");
  const [descricao, setDescricao] = useState(item?.descricao ?? "");
  const [unidadeMedida, setUnidadeMedida] = useState(item?.unidadeMedida ?? "");
  const [tipo, setTipo] = useState<"consumivel" | "emprestavel">(item?.tipo ?? "consumivel");
  const [categoriaId, setCategoriaId] = useState(item?.categoriaId ?? "");
  const [prazoPadraoDias, setPrazoPadraoDias] = useState(item?.prazoPadraoDias?.toString() ?? "");
  const [estoqueMinimo, setEstoqueMinimo] = useState(item?.estoqueMinimo?.toString() ?? "");
  const [pontoReposicao, setPontoReposicao] = useState(item?.pontoReposicao?.toString() ?? "");

  const mutation = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = {
        nome,
        descricao: descricao || undefined,
        unidadeMedida,
        tipo,
        categoriaId: categoriaId || undefined,
        estoqueMinimo: estoqueMinimo ? Number(estoqueMinimo) : undefined,
        pontoReposicao: pontoReposicao ? Number(pontoReposicao) : undefined,
        prazoPadraoDias: prazoPadraoDias ? Number(prazoPadraoDias) : undefined,
      };
      if (item) {
        return customFetch<Item>(`/api/almoxarifado/itens/${item.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
      }
      return customFetch<Item>("/api/almoxarifado/itens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, ativo: true }),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["almox-itens"] });
      toast({ title: item ? "Item atualizado" : "Item criado" });
      onOpenChange(false);
    },
    onError: () => toast({ title: "Erro ao salvar item", variant: "destructive" }),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{item ? "Editar Item" : "Novo Item"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Nome</Label>
            <Input value={nome} onChange={(e) => setNome(e.target.value)} />
          </div>
          <div>
            <Label>Descrição</Label>
            <Textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={2} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Unidade de Medida</Label>
              <Input value={unidadeMedida} onChange={(e) => setUnidadeMedida(e.target.value)} placeholder="un, caixa, kg…" />
            </div>
            <div>
              <Label>Tipo</Label>
              <Select value={tipo} onValueChange={(v) => setTipo(v as "consumivel" | "emprestavel")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="consumivel">Consumível</SelectItem>
                  <SelectItem value="emprestavel">Emprestável</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label>Categoria</Label>
            <Select value={categoriaId} onValueChange={setCategoriaId}>
              <SelectTrigger><SelectValue placeholder="Sem categoria" /></SelectTrigger>
              <SelectContent>
                {categorias.map((c) => (
                  <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Estoque mínimo</Label>
              <Input type="number" value={estoqueMinimo} onChange={(e) => setEstoqueMinimo(e.target.value)} />
            </div>
            <div>
              <Label>Ponto de reposição</Label>
              <Input type="number" value={pontoReposicao} onChange={(e) => setPontoReposicao(e.target.value)} />
            </div>
          </div>
          {tipo === "emprestavel" && (
            <div>
              <Label>Prazo padrão (dias)</Label>
              <Input type="number" value={prazoPadraoDias} onChange={(e) => setPrazoPadraoDias(e.target.value)} />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={() => mutation.mutate()} disabled={!nome || !unidadeMedida || mutation.isPending}>
            {mutation.isPending ? "Salvando…" : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function CatalogoPage() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [showCatDialog, setShowCatDialog] = useState(false);
  const [editCat, setEditCat] = useState<Categoria | undefined>();
  const [showItemDialog, setShowItemDialog] = useState(false);
  const [editItem, setEditItem] = useState<Item | undefined>();

  const { data: categorias = [] } = useQuery<Categoria[]>({
    queryKey: ["almox-categorias"],
    queryFn: () => customFetch<Categoria[]>("/api/almoxarifado/categorias"),
  });

  const { data: itens = [] } = useQuery<Item[]>({
    queryKey: ["almox-itens"],
    queryFn: () => customFetch<Item[]>("/api/almoxarifado/itens"),
  });

  const inativarMutation = useMutation({
    mutationFn: (id: string) =>
      customFetch<void>(`/api/almoxarifado/itens/${id}/inativar`, { method: "PUT" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["almox-itens"] });
      toast({ title: "Item inativado" });
    },
    onError: () => toast({ title: "Erro ao inativar item", variant: "destructive" }),
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Catálogo</h1>

      <Tabs defaultValue="itens">
        <TabsList>
          <TabsTrigger value="itens">Itens</TabsTrigger>
          <TabsTrigger value="categorias">Categorias</TabsTrigger>
        </TabsList>

        <TabsContent value="itens" className="mt-4">
          <div className="flex justify-end mb-4">
            <Button onClick={() => { setEditItem(undefined); setShowItemDialog(true); }}>
              <Plus className="w-4 h-4 mr-2" /> Novo Item
            </Button>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                <TableHead>Categoria</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>Unidade</TableHead>
                <TableHead>Qtd Física</TableHead>
                <TableHead>Reservado</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {itens.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="font-medium">{item.nome}</TableCell>
                  <TableCell>{item.categoriaNome ?? "—"}</TableCell>
                  <TableCell>
                    <Badge variant={item.tipo === "consumivel" ? "secondary" : "outline"}>
                      {item.tipo === "consumivel" ? "Consumível" : "Emprestável"}
                    </Badge>
                  </TableCell>
                  <TableCell>{item.unidadeMedida}</TableCell>
                  <TableCell>{item.quantidadeFisica ?? "—"}</TableCell>
                  <TableCell>{item.quantidadeReservada ?? "—"}</TableCell>
                  <TableCell>
                    <Badge variant={item.ativo ? "default" : "secondary"}>
                      {item.ativo ? "Ativo" : "Inativo"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right space-x-2">
                    <Button size="sm" variant="ghost" onClick={() => { setEditItem(item); setShowItemDialog(true); }}>
                      <Pencil className="w-3.5 h-3.5" />
                    </Button>
                    {item.ativo && (
                      <Button size="sm" variant="ghost" className="text-destructive"
                        onClick={() => inativarMutation.mutate(item.id)}>
                        <PowerOff className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {itens.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-muted-foreground py-8">
                    Nenhum item cadastrado
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="categorias" className="mt-4">
          <div className="flex justify-end mb-4">
            <Button onClick={() => { setEditCat(undefined); setShowCatDialog(true); }}>
              <Plus className="w-4 h-4 mr-2" /> Nova Categoria
            </Button>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                <TableHead>Descrição</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {categorias.map((cat) => (
                <TableRow key={cat.id}>
                  <TableCell className="font-medium">{cat.nome}</TableCell>
                  <TableCell className="text-muted-foreground">{cat.descricao ?? "—"}</TableCell>
                  <TableCell>
                    <Badge variant={cat.ativo ? "default" : "secondary"}>
                      {cat.ativo ? "Ativa" : "Inativa"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="ghost" onClick={() => { setEditCat(cat); setShowCatDialog(true); }}>
                      <Pencil className="w-3.5 h-3.5" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {categorias.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="text-center text-muted-foreground py-8">
                    Nenhuma categoria cadastrada
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TabsContent>
      </Tabs>

      {showCatDialog && (
        <CategoriaDialog
          open={showCatDialog}
          onOpenChange={setShowCatDialog}
          categoria={editCat}
        />
      )}
      {showItemDialog && (
        <ItemDialog
          open={showItemDialog}
          onOpenChange={setShowItemDialog}
          item={editItem}
          categorias={categorias}
        />
      )}
    </div>
  );
}
