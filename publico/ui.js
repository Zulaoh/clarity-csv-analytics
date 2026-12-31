import { SITUACOES, STATUS_CONFERENCIA, STATUS_PEDIDO } from "./regras/conferencia.js";
import { UNIDADES, formatarQuantidade } from "./regras/quantidade.js";

/** Cria um elemento. Texto entra como texto, nunca como HTML. */
export function el(nome, atributos = {}, ...filhos) {
  const no = document.createElement(nome);
  for (const [chave, valor] of Object.entries(atributos)) {
    if (valor === undefined || valor === null || valor === false) continue;
    if (chave.startsWith("on")) no.addEventListener(chave.slice(2), valor);
    else if (chave === "value") no.value = valor;
    else no.setAttribute(chave, valor === true ? "" : valor);
  }
  no.append(...filhos.flat().filter((filho) => filho !== null && filho !== undefined && filho !== false && filho !== ""));
  return no;
}

const DESENHOS = {
  correto: "M4 10.5l4 4 8-9",
  falta: "M10 4v12M5 11l5 5 5-5",
  sobra: "M10 16V4M5 9l5-5 5 5",
  nao_solicitado: "M7 7.5a3 3 0 1 1 4 2.8c-.7.3-1 .8-1 1.7M10 15.5v.5",
  pendente: "M5 10h10",
};
export function icone(nome) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 20 20");
  svg.setAttribute("aria-hidden", "true");
  const traco = document.createElementNS("http://www.w3.org/2000/svg", "path");
  traco.setAttribute("d", DESENHOS[nome]);
  svg.append(traco);
  return svg;
}

export const situacao = (nome) => el("span", { class: `situacao ${nome}` }, icone(nome), SITUACOES[nome]);
export const statusPedido = (status) => el("span", { class: `status ${status}` }, STATUS_PEDIDO[status]);
export function statusConferencia({ status, resultado }) {
  const divergente = resultado === "com_divergencia" && ["aprovada", "parcial"].includes(status);
  return el("span", { class: `status ${status}${divergente ? " divergente" : ""}` }, STATUS_CONFERENCIA[status], divergente && " com divergência");
}

export const quantidade = (milesimos, unidade = "") => (milesimos === null ? "–" : `${formatarQuantidade(milesimos)}${unidade && ` ${unidade}`}`);
export const comSinal = (milesimos) => (milesimos === null ? "–" : milesimos > 0 ? `+${formatarQuantidade(milesimos)}` : formatarQuantidade(milesimos).replace("-", "−"));
export const plural = (total, um, muitos) => `${total} ${total === 1 ? um : muitos}`;
const formatoData = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
export const dataHora = (iso) => (iso ? el("time", { datetime: iso }, formatoData.format(new Date(iso)).replace(",", "")) : "");

export function avisar(mensagem, tipo = "") {
  const no = el("p", { class: tipo }, mensagem);
  document.getElementById("avisos").append(no);
  setTimeout(() => no.remove(), tipo === "erro" ? 9000 : 5000);
}

/** Roda a ação com o botão travado, para um clique duplo não enviar duas vezes. */
export async function ocupar(botao, acao) {
  if (botao.disabled) return;
  botao.disabled = true;
  try { await acao(); } catch (erro) { avisar(erro.message, "erro"); } finally { botao.disabled = false; }
}

/**
 * Tabela que vira uma lista de blocos no celular. Os papéis ARIA ficam explícitos porque
 * mudar o `display` das linhas faz alguns leitores de tela perderem a tabela.
 */
export function tabela(titulo, colunas, linhas, { vazio = "Nada por aqui.", classe = "" } = {}) {
  if (!linhas.length) return el("p", { class: "vazio" }, vazio);
  return el("table", { class: `tabela ${classe}`, role: "table", "aria-label": titulo },
    el("thead", { role: "rowgroup" }, el("tr", { role: "row" }, colunas.map((coluna) => el("th", { scope: "col", role: "columnheader", class: coluna.numero && "numero" }, coluna.titulo)))),
    el("tbody", { role: "rowgroup" }, linhas.map((linha) => el("tr", { role: "row", class: linha.classe, "data-id": linha.id }, linha.celulas.map((celula, i) =>
      el("td", { role: "cell", class: colunas[i].numero && "numero", "data-rotulo": colunas[i].titulo }, celula))))));
}

/** As listas do servidor param em 200 linhas. */
export const avisoDeLimite = (lista) => (lista.length === 200 ? el("p", { class: "vazio" }, "Mostrando 200 resultados. Use a busca e os filtros para achar os outros.") : "");

export const historico = (linhas, comPedido = false) => (linhas.length
  ? el("ol", { class: "historico" }, linhas.map((linha) => el("li", {},
      el("span", {}, linha.conferenciaId && comPedido ? el("a", { href: `#/conferencias/${linha.conferenciaId}` }, linha.descricao) : linha.pedidoId && comPedido ? el("a", { href: `#/pedidos/${linha.pedidoId}` }, linha.descricao) : linha.descricao),
      el("small", {}, linha.usuario, ", ", dataHora(linha.criadoEm), comPedido && linha.pedido && `, pedido ${linha.pedido}`))))
  : el("p", { class: "vazio" }, "Nenhuma atividade ainda."));

let campos = 0;
/** Rótulo, controle e ajuda ligados por id. */
export function campo(rotulo, controle, ajuda) {
  controle.id ||= `campo-${++campos}`;
  if (ajuda) controle.setAttribute("aria-describedby", `${controle.id}-ajuda`);
  return el("div", { class: "campo" }, el("label", { for: controle.id }, rotulo), controle, ajuda && el("small", { id: `${controle.id}-ajuda` }, ajuda));
}
export const seletorUnidade = (valor = "un", extras = {}) => {
  const seletor = el("select", extras, Object.entries(UNIDADES).map(([sigla, { nome }]) => el("option", { value: sigla }, `${sigla} (${nome})`)));
  seletor.value = valor;
  return seletor;
};

/** Diálogo com formulário. `enviar` recebe os campos; se lançar erro, o diálogo continua aberto e mostra o motivo. */
export function dialogo({ titulo, corpo, confirmar, perigo = false, enviar }) {
  const erro = el("p", { class: "erro", role: "alert", hidden: true });
  const botao = el("button", { type: "submit", class: perigo ? "perigo" : "primary" }, confirmar);
  const formulario = el("form", {}, el("h2", { id: "titulo-dialogo" }, titulo), corpo, erro,
    el("div", { class: "acoes" }, el("button", { type: "button", onclick: () => caixa.close() }, "Voltar"), botao));
  const caixa = el("dialog", { "aria-labelledby": "titulo-dialogo", onclose: () => caixa.remove() }, formulario);
  formulario.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    if (botao.disabled) return;
    botao.disabled = true;
    try {
      await enviar(Object.fromEntries(new FormData(formulario)));
      caixa.close();
    } catch (falha) {
      erro.textContent = falha.message;
      erro.hidden = false;
    } finally { botao.disabled = false; }
  });
  document.body.append(caixa);
  caixa.showModal();
}
/** Pergunta só o motivo: usado em cancelar e reabrir. */
export const pedirMotivo = (titulo, explicacao, confirmar, enviar) => dialogo({
  titulo, confirmar, perigo: true,
  corpo: [el("p", {}, explicacao), campo("Motivo", el("textarea", { name: "motivo", rows: 3, required: true }))],
  enviar: ({ motivo }) => enviar(motivo),
});

export const cabecalho = (titulo, texto, ...acoes) => el("header", { class: "cabecalho" },
  el("div", {}, el("h1", { tabindex: "-1" }, titulo), texto && el("p", {}, texto)), acoes.some(Boolean) && el("div", { class: "acoes" }, acoes));
export const link = (texto, href, classe = "botao") => el("a", { href, class: classe }, texto);
