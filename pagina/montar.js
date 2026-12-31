// Monta em _site/ a página pública, com as mesmas regras e estilos do sistema.
import { cpSync, rmSync } from "node:fs";

const raiz = new URL("../", import.meta.url);
const copiar = (de, para) => cpSync(new URL(de, raiz), new URL(`_site/${para}`, raiz), { recursive: true });

rmSync(new URL("_site/", raiz), { recursive: true, force: true });
for (const nome of ["base.css", "estilo.css", "ui.js", "favicon.svg", "fonts", "regras", "estoque", "exemplos"]) copiar(`publico/${nome}`, nome);
for (const nome of ["index.html", "pagina.css", "pagina.js"]) copiar(`pagina/${nome}`, nome);
copiar("docs/demo.gif", "demo.gif");
console.log("Página pública montada em _site/");
