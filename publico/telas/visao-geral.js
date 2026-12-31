import { api } from "../api.js";
import { cabecalho, dataHora, el, historico, link, plural, statusConferencia, statusPedido, tabela } from "../ui.js";

export async function telaVisaoGeral() {
  const [geral, revisao, andamento, pedidos] = await Promise.all([
    api("GET", "/visao-geral"), api("GET", "/conferencias?status=em_revisao"), api("GET", "/conferencias?status=em_andamento"), api("GET", "/pedidos"),
  ]);
  const aguardando = pedidos.filter((pedido) => ["aguardando", "parcialmente_recebido"].includes(pedido.status)).reverse();
  const conferencia = (item) => ({ celulas: [link(`Pedido ${item.pedido}`, `#/conferencias/${item.id}`, ""), item.fornecedor, statusConferencia(item), dataHora(item.iniciadaEm)] });
  // O que espera uma decisão vem antes do que ainda pode ser contado.
  const fila = [
    ...revisao.map(conferencia),
    ...andamento.map(conferencia),
    ...aguardando.map((item) => ({ celulas: [link(`Pedido ${item.numero}`, `#/pedidos/${item.id}`, ""), item.fornecedor, statusPedido(item.status), dataHora(item.criadoEm)] })),
  ];
  const total = (valor, nome, href, classe) => el("li", { class: classe }, el("a", { href }, el("strong", {}, String(valor)), el("span", {}, nome)));
  return el("div", {},
    cabecalho(fila.length ? `${plural(fila.length, "recebimento espera", "recebimentos esperam")} você` : "Nenhum recebimento na fila", null, link("Novo pedido", "#/pedidos/novo", "botao primary")),
    el("ul", { class: "totais" },
      total(geral.aguardando, "aguardando conferência", "#/pedidos?status=aguardando"),
      total(geral.emAndamento, "em andamento", "#/historico?status=em_andamento"),
      total(geral.emRevisao, "em revisão", "#/historico?status=em_revisao", geral.emRevisao ? "atencao" : ""),
      total(geral.aprovadas, "aprovados", "#/historico?status=aprovada"),
      total(geral.comDivergencia, "com divergência", "#/historico?status=divergencia")),
    el("div", { class: "colunas" },
      el("section", {}, el("h2", {}, "Fila"), tabela("Fila de recebimentos", [{ titulo: "Recebimento" }, { titulo: "Fornecedor" }, { titulo: "Situação" }, { titulo: "Desde" }], fila.slice(0, 12), { vazio: "Tudo conferido. Cadastre ou importe um pedido para começar." })),
      el("section", {}, el("h2", {}, "Atividades recentes"), historico(geral.atividades, true))));
}
