// Regras do recebimento. Sem tela e sem banco: o servidor, a demonstração e os testes usam este mesmo arquivo.

export const SITUACOES = {
  correto: "Correto",
  falta: "Falta",
  sobra: "Sobra",
  nao_solicitado: "Não solicitado",
  pendente: "Sem lançamento",
};

export const STATUS_CONFERENCIA = {
  em_andamento: "Em andamento",
  em_revisao: "Em revisão",
  aprovada: "Aprovada",
  parcial: "Parcial",
  reprovada: "Reprovada",
  cancelada: "Cancelada",
};

export const STATUS_PEDIDO = {
  rascunho: "Rascunho",
  aguardando: "Aguardando conferência",
  em_conferencia: "Em conferência",
  parcialmente_recebido: "Parcialmente recebido",
  concluido: "Concluído",
  cancelado: "Cancelado",
};

/**
 * Compara produto a produto.
 * `esperados` e `recebidos` são listas de { produtoId, sku, descricao, unidade, quantidade }.
 * Enquanto a contagem está aberta, item sem lançamento é "pendente"; depois de encerrada, é falta.
 */
export function comparar(esperados, recebidos, { encerrada = false } = {}) {
  const contados = new Map(recebidos.filter((item) => item.quantidade > 0).map((item) => [item.produtoId, item]));
  const linhas = [];
  for (const item of esperados) {
    const contado = contados.get(item.produtoId);
    contados.delete(item.produtoId);
    // Saldo zero: já chegou tudo em outra conferência, então só aparece se chegar mais.
    if (item.quantidade <= 0 && !contado) continue;
    const esperado = Math.max(0, item.quantidade);
    linhas.push(linha(item, esperado, contado?.quantidade ?? (encerrada ? 0 : null)));
  }
  for (const item of contados.values()) linhas.push({ ...linha(item, 0, item.quantidade), situacao: "nao_solicitado" });
  return linhas;
}

function linha({ produtoId, sku, descricao, unidade }, esperado, recebido) {
  const diferenca = recebido === null ? null : recebido - esperado;
  const situacao = recebido === null ? "pendente" : diferenca < 0 ? "falta" : diferenca > 0 ? "sobra" : "correto";
  return { produtoId, sku, descricao, unidade, esperado, recebido, diferenca, situacao };
}

/** O resultado conta produtos, nunca volumes: 14 de A mais 1 de D também somam 15. */
export function resumir(linhas) {
  const pendentes = linhas.filter((item) => item.situacao === "pendente").length;
  const corretos = linhas.filter((item) => item.situacao === "correto").length;
  const divergencias = linhas.length - corretos - pendentes;
  const resultado = pendentes || !linhas.length ? "incompleta" : divergencias ? "com_divergencia" : "sem_divergencia";
  return { total: linhas.length, corretos, divergencias, pendentes, resultado };
}

/**
 * Pistas de troca: mesma unidade e a quantidade que falta em um é a que sobrou no outro.
 * É só uma sugestão. Quem confirma é uma pessoa, e a divergência continua no relatório.
 */
export function sugerirTrocas(linhas, associacoes = []) {
  const usados = new Set(associacoes.flatMap((troca) => [troca.esperadoId, troca.recebidoId]));
  const faltas = linhas.filter((item) => item.situacao === "falta" && !usados.has(item.produtoId));
  return linhas
    .filter((item) => item.situacao === "nao_solicitado" && !usados.has(item.produtoId))
    .flatMap((recebido) =>
      faltas
        .filter((falta) => falta.unidade === recebido.unidade && -falta.diferenca === recebido.recebido)
        .map((falta) => ({ esperadoId: falta.produtoId, recebidoId: recebido.produtoId, quantidade: recebido.recebido })));
}

/** Confere se a troca cabe na falta e no item inesperado, descontando o que já foi associado. */
export function validarTroca(linhas, associacoes, { esperadoId, recebidoId, quantidade }) {
  const falta = linhas.find((item) => item.produtoId === esperadoId && item.situacao === "falta");
  const inesperado = linhas.find((item) => item.produtoId === recebidoId && item.situacao === "nao_solicitado");
  if (!falta || !inesperado) throw new Error("A troca liga um produto em falta a um produto não solicitado.");
  const usado = (campo, id) => associacoes.filter((troca) => troca[campo] === id).reduce((soma, troca) => soma + troca.quantidade, 0);
  const disponivel = Math.min(-falta.diferenca - usado("esperadoId", esperadoId), inesperado.recebido - usado("recebidoId", recebidoId));
  if (quantidade > disponivel) throw new Error("A quantidade da troca passa da falta ou do que chegou do outro produto.");
}

/** Status depois de encerrar a contagem. Contagem incompleta não passa daqui. */
export function statusAoEncerrar(resumo) {
  if (resumo.resultado === "incompleta") throw new Error("Há produtos sem lançamento.");
  return resumo.resultado === "sem_divergencia" ? "aprovada" : "em_revisao";
}

export function validarDecisao(linhas, decisao, motivo) {
  if (!["aprovada", "parcial", "reprovada"].includes(decisao)) throw new Error("Escolha aprovar, receber parcialmente ou reprovar.");
  if (!String(motivo ?? "").trim()) throw new Error("Explique o motivo da decisão.");
  if (decisao === "parcial" && !linhas.some((item) => item.situacao === "falta")) throw new Error("Não há falta neste recebimento, então não existe saldo para aguardar.");
  if (decisao !== "reprovada" && !linhas.some((item) => item.recebido > 0)) throw new Error("Nada foi recebido. A única decisão possível é reprovar.");
}

/** O que acontece com o pedido. Só a decisão "parcial" mantém o saldo aberto. */
export function statusDoPedido(decisao, jaRecebeuAntes) {
  if (decisao === "aprovada") return "concluido";
  if (decisao === "parcial" || jaRecebeuAntes) return "parcialmente_recebido";
  return "aguardando";
}
