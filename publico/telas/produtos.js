import { api } from "../api.js";
import { UNIDADES } from "../regras/quantidade.js";
import { cabecalho, el, link, tabela } from "../ui.js";

export async function telaProdutos() {
  const produtos = await api("GET", "/produtos");
  const resultado = el("div", { "aria-live": "polite" });
  const busca = el("input", { type: "search", placeholder: "Buscar por SKU ou descrição", "aria-label": "Buscar por SKU ou descrição" });
  const desenhar = () => {
    const termo = busca.value.trim().toLowerCase();
    const achados = produtos.filter((item) => `${item.sku} ${item.descricao}`.toLowerCase().includes(termo)).slice(0, 200);
    resultado.replaceChildren(tabela("Produtos", [{ titulo: "SKU" }, { titulo: "Descrição" }, { titulo: "Unidade" }], achados.map((item) => ({ celulas: [item.sku, item.descricao, UNIDADES[item.unidade].nome] })), { vazio: "Nenhum produto encontrado." }));
  };
  busca.addEventListener("input", desenhar);
  desenhar();
  return el("div", {}, cabecalho("Produtos", "Um produto novo entra aqui quando aparece em um pedido, em uma conferência ou em um CSV.", link("Importar CSV", "#/importar/produtos")),
    el("div", { class: "filtros" }, el("div", { class: "campo busca" }, busca)), resultado);
}
