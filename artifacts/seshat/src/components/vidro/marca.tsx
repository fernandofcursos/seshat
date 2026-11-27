import { Link } from "wouter";

/** Marca do Seshat na barra superior: heliê de Seshat (estrela de 7 pontas + bastão + chifres) e nome a partir de `sm` (`sempreComNome` mostra o nome em qualquer largura). Sem `href` não é link. */
export function Marca({ href, sempreComNome = false }: { href?: string; sempreComNome?: boolean }) {
  const classes = "flex shrink-0 items-center gap-2 rounded-lg px-1.5 py-1 text-lg font-semibold tracking-wide text-foreground";
  const conteudo = (
    <>
      <svg className="h-6 w-6 shrink-0" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <polygon
          points="32,10 34.25,18.09 42.16,14.89 37.26,21.80 44.67,25.89 36.22,26.37 37.41,34.82 32,28.40 26.59,34.82 27.78,26.37 19.33,25.89 26.74,21.80 21.84,14.89 29.75,18.09"
          fill="currentColor"
        />
        <line x1="32" y1="36" x2="32" y2="57" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M 30.5,36 Q 21,42 16,53" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M 33.5,36 Q 43,42 48,53" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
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
