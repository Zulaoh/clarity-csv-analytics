import { api } from "../api.js";
import { STATUS_PEDIDO } from "../regras/conferencia.js";
import { formatarQuantidade, normalizarSku } from "../regras/quantidade.js";
import { avisar, avisoDeLimite, cabecalho, campo, dataHora, el, historico, link, ocupar, pedirMotivo, plural, quantidade, seletorUnidade, statusConferencia, statusPedido, tabela } from "../ui.js";
import { filtros } from "./filtros.js";

export async function telaPedidos({ aoSair }) {
  const resultado = el("div", { "aria-live": "polite" });
  const barra = await filtros({
    busca: "Buscar por número, fornecedor ou produto",
    status: [["a_conferir", "A conferir"], ...Object.entries(STATUS_PEDIDO)],
    aoSair,
    aoMudar: async (consulta) => {
      const pedidos = await api("GET", `/pedidos?${consulta}`);
      return () => resultado.replaceChildren(tabela("Pedidos", [{ titulo: "Pedido" }, { titulo: "Fornecedor" }, { titulo: "Produtos", numero: true }, { titulo: "Situação" }, { titulo: "Criado em" }],
        pedidos.map((pedido) => ({ celulas: [link(pedido.numero, `#/pedidos/${pedido.id}`, ""), pedido.fornecedor, String(pedido.itens), statusPedido(pedido.status), dataHora(pedido.criadoEm)] })),
        { vazio: "Nenhum pedido com esses filtros." }), avisoDeLimite(pedidos));
    },
  });
  return el("div", {}, cabecalho("Pedidos", null, link("Importar CSV", "#/importar/pedidos"), link("Novo pedido", "#/pedidos/novo", "botao primary")), barra, resultado);
}

export async function telaPedido({ usuario, parametros: [id], recarregar }) {
  const pedido = await api("GET", `/pedidos/${id}`);
  const aberta = pedido.conferencias.find((conferencia) => ["em_andamento", "em_revisao"].includes(conferencia.status));
  const enviar = (rota, corpo = {}) => api("POST", `/pedidos/${id}/${rota}`, { versao: pedido.versao, ...corpo });
  const parcial = pedido.itens.some((item) => item.recebido);

  const acoes = [
    usuario.papel === "responsavel" && ["rascunho", "aguardando", "parcialmente_recebido"].includes(pedido.status) && el("button", { type: "button", onclick: () =>
      pedirMotivo(`Cancelar o pedido ${pedido.numero}?`, "Ele sai da fila e não poderá mais ser conferido. O histórico continua.", "Cancelar pedido", async (motivo) => { await enviar("cancelar", { motivo }); recarregar(); }) }, "Cancelar pedido"),
    pedido.status === "rascunho" && link("Editar", `#/pedidos/${id}/editar`),
    pedido.status === "rascunho" && el("button", { type: "button", class: "primary", onclick: (evento) => ocupar(evento.currentTarget, async () => { await enviar("liberar"); recarregar(); }) }, "Liberar para conferência"),
    ["aguardando", "parcialmente_recebido"].includes(pedido.status) && el("button", { type: "button", class: "primary", onclick: (evento) => ocupar(evento.currentTarget, async () => {
      const conferencia = await enviar("conferencias");
      location.hash = `#/conferencias/${conferencia.id}`;
    }) }, parcial ? "Conferir o saldo" : "Iniciar conferência"),
    aberta && link("Abrir conferência", `#/conferencias/${aberta.id}`, "botao primary"),
  ];
  return el("div", {},
    cabecalho(`Pedido ${pedido.numero}`, el("span", { class: "meta" }, pedido.fornecedor, statusPedido(pedido.status)), ...acoes),
    pedido.observacoes && el("p", { class: "observacoes" }, pedido.observacoes),
    el("div", { class: "colunas" },
      el("div", {},
        el("section", {}, el("h2", {}, "Produtos"), tabela("Produtos do pedido", [{ titulo: "Produto" }, { titulo: "Pedido", numero: true }, { titulo: "Recebido", numero: true }, { titulo: "Saldo", numero: true }],
          pedido.itens.map((item) => ({ celulas: [produto(item), quantidade(item.pedido, item.unidade), quantidade(item.recebido, item.unidade), quantidade(Math.max(0, item.pedido - item.recebido), item.unidade)] })))),
        el("section", {}, el("h2", {}, "Conferências"), tabela("Conferências do pedido", [{ titulo: "Conferência" }, { titulo: "Responsável" }, { titulo: "Situação" }, { titulo: "Iniciada em" }],
          pedido.conferencias.map((item) => ({ celulas: [link(`Conferência ${item.numero}`, `#/conferencias/${item.id}`, ""), item.responsavel, statusConferencia(item), dataHora(item.iniciadaEm)] })), { vazio: "Este pedido ainda não foi conferido." }))),
      el("section", {}, el("h2", {}, "Histórico"), historico(pedido.historico))));
}
export const produto = ({ sku, descricao }) => el("span", { class: "produto" }, el("strong", {}, descricao), el("small", {}, sku));

export async function telaFormulario({ parametros: [id] }) {
  const [pedido, fornecedores, produtos] = await Promise.all([id ? api("GET", `/pedidos/${id}`) : null, api("GET", "/fornecedores"), api("GET", "/produtos")]);
  const catalogo = new Map(produtos.map((item) => [item.sku, item]));
  const itens = el("div", { class: "itens-pedido" });
  const erro = el("p", { class: "erro", role: "alert", hidden: true });

  function linha(item = {}) {
    const entradas = {
      sku: el("input", { value: item.sku ?? "", list: "catalogo", autocomplete: "off", autocapitalize: "characters", required: true }),
      descricao: el("input", { value: item.descricao ?? "", required: true }),
      unidade: seletorUnidade(item.unidade),
      quantidade: el("input", { value: item.pedido ? formatarQuantidade(item.pedido) : "", inputmode: "decimal", autocomplete: "off", required: true }),
    };
    const conhecer = () => {
      const achado = catalogo.get(normalizarSku(entradas.sku.value));
      if (achado) { entradas.descricao.value = achado.descricao; entradas.unidade.value = achado.unidade; }
      entradas.descricao.readOnly = Boolean(achado);
      entradas.unidade.disabled = Boolean(achado);
    };
    entradas.sku.addEventListener("input", conhecer);
    const remover = el("button", { type: "button", class: "quiet", onclick: () => {
      no.remove();
      if (!itens.children.length) itens.append(linha());
      itens.lastElementChild.querySelector("input").focus();
    } }, "Remover");
    const no = el("fieldset", {}, el("legend", { class: "sr-only" }, "Produto"), campo("SKU", entradas.sku), campo("Descrição", entradas.descricao), campo("Unidade", entradas.unidade), campo("Quantidade", entradas.quantidade), remover);
    no.ler = () => Object.fromEntries(Object.entries(entradas).map(([nome, controle]) => [nome, controle.value]));
    conhecer();
    return no;
  }
  itens.append(...(pedido?.itens ?? [{}]).map(linha));

  const numero = el("input", { value: pedido?.numero ?? "", autocomplete: "off", required: true, autofocus: true });
  const fornecedor = el("input", { value: pedido?.fornecedor ?? "", list: "fornecedores", autocomplete: "off", required: true });
  const observacoes = el("textarea", { rows: 2 }, pedido?.observacoes ?? "");
  const formulario = el("form", { class: "formulario" },
    el("div", { class: "par" }, campo("Número do pedido", numero), campo("Fornecedor", fornecedor)),
    el("h2", {}, "Produtos esperados"), itens,
    el("button", { type: "button", onclick: () => { itens.append(linha()); itens.lastElementChild.querySelector("input").focus(); } }, "Adicionar produto"),
    campo("Observações", observacoes), erro,
    el("div", { class: "acoes" }, link("Voltar", id ? `#/pedidos/${id}` : "#/pedidos"), el("button", { type: "submit", value: "rascunho" }, "Salvar rascunho"), el("button", { type: "submit", class: "primary", value: "liberar" }, "Salvar e liberar")),
    el("datalist", { id: "fornecedores" }, fornecedores.map((item) => el("option", { value: item.nome }))),
    el("datalist", { id: "catalogo" }, produtos.map((item) => el("option", { value: item.sku }, item.descricao))));
  formulario.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    const botao = evento.submitter ?? formulario.querySelector(".primary");
    if (botao.disabled) return;
    botao.disabled = true;
    erro.hidden = true;
    try {
      const corpo = { numero: numero.value, fornecedor: fornecedor.value, observacoes: observacoes.value, itens: [...itens.children].map((no) => no.ler()), versao: pedido?.versao };
      const salvo = await api(id ? "PUT" : "POST", id ? `/pedidos/${id}` : "/pedidos", corpo);
      avisar(`Pedido ${salvo.numero} salvo com ${plural(salvo.itens.length, "produto", "produtos")}.`);
      // Já está salvo: se liberar falhar, a pessoa continua na tela do pedido em vez de criar outro.
      if (botao.value === "liberar") await api("POST", `/pedidos/${salvo.id}/liberar`, { versao: salvo.versao }).catch((falha) => avisar(`Ficou como rascunho. ${falha.message}`, "erro"));
      location.hash = `#/pedidos/${salvo.id}`;
    } catch (falha) {
      erro.textContent = falha.message;
      erro.hidden = false;
    } finally { botao.disabled = false; }
  });
  return el("div", {}, cabecalho(pedido ? `Editar pedido ${pedido.numero}` : "Novo pedido"), formulario);
}
