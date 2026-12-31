import { api } from "../api.js";
import { readText } from "../regras/arquivo.js";
import { avisar, cabecalho, campo, el, link, plural, quantidade, tabela } from "../ui.js";

const TIPOS = {
  pedidos: { titulo: "Importar pedidos", colunas: "numero_pedido, fornecedor, sku, descricao, unidade e quantidade", exemplo: "pedidos-exemplo.csv", outro: ["Importar produtos", "#/importar/produtos"] },
  produtos: { titulo: "Importar produtos", colunas: "sku, descricao e unidade", exemplo: "produtos-exemplo.csv", outro: ["Importar pedidos", "#/importar/pedidos"] },
};

export async function telaImportar({ parametros: [tipo] }) {
  const { titulo, colunas, exemplo, outro } = TIPOS[tipo];
  const resultado = el("div", { "aria-live": "polite" });
  const arquivo = el("input", { type: "file", accept: ".csv,text/csv" });

  function mostrar(previa, texto) {
    const { erros } = previa;
    const linhas = tipo === "pedidos"
      ? previa.pedidos.flatMap((pedido) => pedido.itens.map((item) => [String(item.linha), pedido.numero, pedido.fornecedor, item.sku, item.descricao, item.quantidade ? quantidade(item.quantidade, item.unidade) : "inválida"]))
      : previa.produtos.map((item) => [String(item.linha), item.sku, item.descricao, item.unidade, item.novo ? "novo" : "já cadastrado"]);
    const cabecalhos = tipo === "pedidos" ? ["Linha", "Pedido", "Fornecedor", "SKU", "Descrição", "Quantidade"] : ["Linha", "SKU", "Descrição", "Unidade", "Cadastro"];
    const comErro = new Set(erros.map((erro) => String(erro.linha)));
    const total = tipo === "pedidos" ? plural(previa.pedidos.length, "pedido", "pedidos") : plural(previa.produtos.length, "produto", "produtos");
    const botao = el("button", { type: "button", class: "primary", onclick: async () => {
      botao.disabled = true;
      try {
        const feito = await api("POST", `/importacao/${tipo}`, { texto, confirmar: true });
        avisar(tipo === "pedidos" ? `${plural(feito.importados, "pedido importado", "pedidos importados")} como rascunho.` : `${plural(feito.importados, "produto novo", "produtos novos")}, ${plural(feito.existentes, "já cadastrado", "já cadastrados")}.`);
        location.hash = tipo === "pedidos" ? "#/pedidos?status=rascunho" : "#/produtos";
      } catch (erro) {
        if (erro.erros) mostrar({ ...previa, erros: erro.erros }, texto); else avisar(erro.message, "erro");
      } finally { botao.disabled = false; }
    } }, `Importar ${total}`);
    resultado.replaceChildren(...[
      erros.length
        ? el("section", { class: "erros-csv" }, el("h2", {}, `${plural(erros.length, "erro impede", "erros impedem")} a importação`), el("p", {}, "Nada foi gravado. Corrija o arquivo e escolha de novo."),
            el("ol", {}, erros.slice(0, 50).map((erro) => el("li", {}, el("strong", {}, `Linha ${erro.linha}`), ` ${erro.mensagem}`))), erros.length > 50 && el("p", {}, `Mais ${erros.length - 50} erros não mostrados.`))
        : el("div", { class: "acoes" }, botao),
      el("section", {}, el("h2", {}, `Prévia: ${total}`), tabela("Prévia do arquivo", cabecalhos.map((nome) => ({ titulo: nome, numero: nome === "Quantidade" })), linhas.slice(0, 100).map((celulas) => ({ celulas, classe: comErro.has(celulas[0]) && "com-erro" }))),
        linhas.length > 100 && el("p", { class: "vazio" }, `Mostrando 100 de ${linhas.length} linhas. Todas foram verificadas.`)),
    ].filter(Boolean));
  }
  arquivo.addEventListener("change", async () => {
    const [escolhido] = arquivo.files;
    if (!escolhido) return;
    try {
      const texto = await readText(escolhido);
      mostrar(await api("POST", `/importacao/${tipo}`, { texto }), texto);
    } catch (erro) {
      resultado.replaceChildren(el("p", { class: "erro", role: "alert" }, erro.message));
    }
    // Permite escolher o mesmo arquivo depois de corrigido.
    arquivo.value = "";
  });
  return el("div", {}, cabecalho(titulo, "Nada é gravado antes de você conferir a prévia.", link(...outro)),
    el("div", { class: "formulario" }, campo("Arquivo CSV", arquivo, `Colunas obrigatórias: ${colunas}.`), el("p", {}, el("a", { href: `exemplos/${exemplo}`, download: true }, "Baixar um arquivo de exemplo"))), resultado);
}
