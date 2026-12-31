import { SITUACOES, STATUS_CONFERENCIA } from "../publico/regras/conferencia.js";
import { serializeCsv } from "../publico/regras/csv.js";

const numero = (milesimos) => String(milesimos / 1000).replace(".", ",");

/** CSV com ponto e vírgula e BOM: abre certo no Excel em português. */
export function relatorioCsv(conferencia) {
  const trocaDe = (id) => conferencia.trocas.filter((troca) => troca.esperadoId === id || troca.recebidoId === id).map((troca) => {
    const [esperado, recebido] = [troca.esperadoId, troca.recebidoId].map((alvo) => conferencia.itens.find((item) => item.produtoId === alvo).sku);
    return `${numero(troca.quantidade)} de ${recebido} no lugar de ${esperado}`;
  }).join(" | ");
  const colunas = ["pedido", "fornecedor", "conferencia", "responsavel", "data", "status", "sku", "descricao", "unidade", "esperado", "recebido", "diferenca", "situacao", "troca_confirmada", "motivo_da_decisao", "observacoes"];
  const linhas = conferencia.itens.map((item) => ({
    pedido: conferencia.pedido, fornecedor: conferencia.fornecedor, conferencia: conferencia.numero, responsavel: conferencia.responsavel,
    data: conferencia.finalizadaEm ?? conferencia.iniciadaEm, status: STATUS_CONFERENCIA[conferencia.status],
    sku: item.sku, descricao: item.descricao, unidade: item.unidade, esperado: numero(item.esperado),
    recebido: item.recebido === null ? "" : numero(item.recebido), diferenca: item.diferenca === null ? "" : numero(item.diferenca),
    situacao: SITUACOES[item.situacao], troca_confirmada: trocaDe(item.produtoId), motivo_da_decisao: conferencia.motivo, observacoes: conferencia.observacoes,
  }));
  return `\uFEFF${serializeCsv(colunas, linhas, ";")}`;
}
