import { api } from "../api.js";
import { STATUS_CONFERENCIA } from "../regras/conferencia.js";
import { avisoDeLimite, cabecalho, dataHora, el, link, statusConferencia, tabela } from "../ui.js";
import { filtros } from "./filtros.js";

export async function telaHistorico({ aoSair }) {
  const resultado = el("div", { "aria-live": "polite" });
  const barra = await filtros({
    busca: "Buscar por pedido, fornecedor ou responsável",
    status: [["divergencia", "Com divergência"], ...Object.entries(STATUS_CONFERENCIA)],
    datas: true,
    aoSair,
    aoMudar: async (consulta) => {
      const conferencias = await api("GET", `/conferencias?${consulta}`);
      return () => resultado.replaceChildren(tabela("Conferências", [{ titulo: "Conferência" }, { titulo: "Fornecedor" }, { titulo: "Responsável" }, { titulo: "Situação" }, { titulo: "Iniciada em" }],
        conferencias.map((item) => ({ celulas: [link(`Pedido ${item.pedido}, conferência ${item.numero}`, `#/conferencias/${item.id}`, ""), item.fornecedor, item.responsavel, statusConferencia(item), dataHora(item.iniciadaEm)] })),
        { vazio: "Nenhuma conferência com esses filtros." }), avisoDeLimite(conferencias));
    },
  });
  return el("div", {}, cabecalho("Histórico de conferências"), barra, resultado);
}
