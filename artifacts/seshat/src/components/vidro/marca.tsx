import { Link } from "wouter";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

/** Marca do Seshat na barra superior: ícone do app (estrela, ankh e crescentes) e nome a partir de `sm` (`sempreComNome` mostra o nome em qualquer largura). Sem `href` não é link. */
export function Marca({ href, sempreComNome = false }: { href?: string; sempreComNome?: boolean }) {
  const classes = "flex shrink-0 items-center gap-2 rounded-lg px-1.5 py-1 text-lg font-semibold tracking-wide text-foreground";
  const conteudo = (
    <>
      <img src={`${BASE}/favicon-48-v2.png`} alt="" aria-hidden="true" width={28} height={28} className="h-7 w-7 shrink-0 rounded-md" />
      <span className={sempreComNome ? undefined : "hidden sm:inline"}>Seshat</span>
    </>
  );
  if (!href) return <div className={classes}>{conteudo}</div>;
  return (
    <Link href={href} aria-label="Seshat — início" className={`vd-foco ${classes}`}>
      {conteudo}
    </Link>
  );
}
