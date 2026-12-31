import { comparar, resumir, statusAoEncerrar, statusDoPedido, STATUS_CONFERENCIA, sugerirTrocas, validarDecisao, validarTroca } from "../publico/regras/conferencia.js";
import { formatarQuantidade, lerQuantidade } from "../publico/regras/quantidade.js";
import { agora, transacao } from "./banco.js";
import { Falha, validar } from "./falha.js";
import { conferirVersao, historicoDaConferencia, registrar } from "./historico.js";
import { acharOuCriarProduto, exigirPedido, saldos } from "./pedidos.js";

const ABERTAS = ["em_andamento", "em_revisao"];

function linhasDaConferencia(db, conferencia) {
  if (!ABERTAS.includes(conferencia.status)) {
    return db.prepare(`SELECT produto_id produtoId, sku, descricao, unidade, esperado, recebido, diferenca, situacao
      FROM resultado_itens WHERE conferencia_id = ? ORDER BY situacao = 'nao_solicitado', sku`).all(conferencia.id);
  }
  const esperados = saldos(db, conferencia.pedido_id).map((item) => ({ ...item, quantidade: item.pedido - item.recebido }));
  const recebidos = db.prepare(`SELECT d.id produtoId, d.sku, d.descricao, d.unidade, SUM(l.quantidade) quantidade
    FROM lancamentos l JOIN produtos d ON d.id = l.produto_id WHERE l.conferencia_id = ? GROUP BY d.id ORDER BY d.sku`).all(conferencia.id);
  return comparar(esperados, recebidos, { encerrada: conferencia.status === "em_revisao" });
}

const trocasAtivas = (db, id) => db.prepare(`SELECT a.id, a.esperado_id esperadoId, a.recebido_id recebidoId, a.quantidade, a.motivo, u.nome usuario, e.sku esperado, r.sku recebido
  FROM associacoes a JOIN usuarios u ON u.id = a.usuario_id JOIN produtos e ON e.id = a.esperado_id JOIN produtos r ON r.id = a.recebido_id WHERE a.conferencia_id = ? AND a.desfeita_em IS NULL ORDER BY a.id`).all(id);

export function buscarConferencia(db, id) {
  const linha = db.prepare(`SELECT c.*, p.numero pedido, f.nome fornecedor, u.nome responsavel, d.nome decididaPor
    FROM conferencias c JOIN pedidos p ON p.id = c.pedido_id JOIN fornecedores f ON f.id = p.fornecedor_id
    JOIN usuarios u ON u.id = c.responsavel_id LEFT JOIN usuarios d ON d.id = c.decidida_por WHERE c.id = ?`).get(id);
  if (!linha) throw new Falha(404, "Conferência não encontrada.");
  const itens = linhasDaConferencia(db, linha);
  const trocas = trocasAtivas(db, id);
  return {
    id: linha.id, numero: linha.numero, versao: linha.versao, status: linha.status, resultado: linha.resultado,
    pedidoId: linha.pedido_id, pedido: linha.pedido, fornecedor: linha.fornecedor, responsavel: linha.responsavel,
    iniciadaEm: linha.iniciada_em, encerradaEm: linha.encerrada_em, finalizadaEm: linha.finalizada_em,
    decididaPor: linha.decididaPor, motivo: linha.motivo, observacoes: linha.observacoes,
    itens, resumo: resumir(itens), trocas,
    sugestoes: ABERTAS.includes(linha.status) ? sugerirTrocas(itens, trocas) : [],
    lancamentos: db.prepare(`SELECT l.id, d.sku, d.descricao, d.unidade, l.quantidade, u.nome usuario, l.criado_em criadoEm, l.estorna_id estornaId,
        EXISTS (SELECT 1 FROM lancamentos e WHERE e.estorna_id = l.id) estornado
      FROM lancamentos l JOIN produtos d ON d.id = l.produto_id JOIN usuarios u ON u.id = l.usuario_id WHERE l.conferencia_id = ? ORDER BY l.id DESC`).all(id),
    historico: historicoDaConferencia(db, id),
  };
}

export function listarConferencias(db, { busca = "", status = "", de = "", ate = "" } = {}) {
  const termo = `%${String(busca).trim()}%`;
  const divergente = status === "divergencia";
  return db.prepare(`SELECT c.id, c.numero, c.status, c.resultado, p.numero pedido, f.nome fornecedor, u.nome responsavel, c.iniciada_em iniciadaEm, c.finalizada_em finalizadaEm
    FROM conferencias c JOIN pedidos p ON p.id = c.pedido_id JOIN fornecedores f ON f.id = p.fornecedor_id JOIN usuarios u ON u.id = c.responsavel_id
    WHERE (p.numero LIKE ? OR f.nome LIKE ? OR u.nome LIKE ?) AND (? = '' OR c.status = ?) AND (? = 0 OR c.resultado = 'com_divergencia')
      AND (? = '' OR c.iniciada_em >= ?) AND (? = '' OR c.iniciada_em < ?)
    ORDER BY c.id DESC LIMIT 200`).all(termo, termo, termo, divergente ? "" : status, divergente ? "" : status, Number(divergente), de, de, ate, ate);
}

export function iniciarConferencia(db, pedidoId, { versao }, usuario) {
  const id = transacao(db, () => {
    const pedido = exigirPedido(db, pedidoId, versao, ["aguardando", "parcialmente_recebido"], "Só um pedido liberado pode ser conferido.");
    const { proximo } = db.prepare("SELECT COALESCE(MAX(numero), 0) + 1 proximo FROM conferencias WHERE pedido_id = ?").get(pedidoId);
    const novo = Number(db.prepare("INSERT INTO conferencias (pedido_id, numero, responsavel_id, iniciada_em) VALUES (?, ?, ?, ?)").run(pedidoId, proximo, usuario.id, agora()).lastInsertRowid);
    db.prepare("UPDATE pedidos SET status = 'em_conferencia', versao = versao + 1 WHERE id = ?").run(pedidoId);
    registrar(db, usuario, `Iniciou a conferência ${proximo} do pedido ${pedido.numero}`, { pedidoId, conferenciaId: novo });
    return novo;
  });
  return buscarConferencia(db, id);
}

function exigir(db, id, permitidos, mensagem) {
  const conferencia = db.prepare("SELECT * FROM conferencias WHERE id = ?").get(id);
  if (!conferencia) throw new Falha(404, "Conferência não encontrada.");
  if (!permitidos.includes(conferencia.status)) throw new Falha(409, `${mensagem} Ela está em: ${STATUS_CONFERENCIA[conferencia.status]}.`);
  return conferencia;
}
const exigirVersao = (db, conferencia, versao) => conferirVersao(conferencia.versao, versao, historicoDaConferencia(db, conferencia.id)[0], "esta conferência");

/** Toda mudança sobe a versão e deixa uma linha no histórico. */
function anotar(db, conferencia, usuario, descricao) {
  db.prepare("UPDATE conferencias SET versao = versao + 1 WHERE id = ?").run(conferencia.id);
  registrar(db, usuario, descricao, { pedidoId: conferencia.pedido_id, conferenciaId: conferencia.id });
}

export function lancar(db, id, { sku, quantidade, chave, descricao, unidade }, usuario) {
  if (!/^[\w-]{16,64}$/.test(String(chave ?? ""))) throw new Falha(422, "Lançamento sem identificação.");
  const aviso = transacao(db, () => {
    const conferencia = exigir(db, id, ["em_andamento"], "A contagem já foi encerrada.");
    const repetido = db.prepare("SELECT conferencia_id FROM lancamentos WHERE chave = ?").get(chave);
    if (repetido) {
      if (repetido.conferencia_id !== conferencia.id) throw new Falha(409, "Esta identificação já foi usada em outra conferência.");
      return "Este lançamento já estava salvo. Não contei de novo.";
    }
    const produto = acharOuCriarProduto(db, { sku, descricao, unidade });
    const milesimos = validar(() => lerQuantidade(quantidade, produto.unidade));
    const antes = db.prepare("SELECT COALESCE(SUM(quantidade), 0) total FROM lancamentos WHERE conferencia_id = ? AND produto_id = ?").get(id, produto.id).total;
    const ultimo = db.prepare("SELECT u.nome FROM lancamentos l JOIN usuarios u ON u.id = l.usuario_id WHERE l.conferencia_id = ? AND l.produto_id = ? ORDER BY l.id DESC LIMIT 1").get(id, produto.id);
    db.prepare("INSERT INTO lancamentos (conferencia_id, produto_id, quantidade, usuario_id, criado_em, chave) VALUES (?, ?, ?, ?, ?, ?)").run(id, produto.id, milesimos, usuario.id, agora(), chave);
    anotar(db, conferencia, usuario, `Lançou ${formatarQuantidade(milesimos)} ${produto.unidade} de ${produto.sku}`);
    desfazerTrocasDo(db, conferencia, produto, usuario);
    return antes > 0 ? `${produto.sku} já tinha ${formatarQuantidade(antes)} ${produto.unidade}, o último lançamento de ${ultimo.nome}. Somei: agora são ${formatarQuantidade(antes + milesimos)}.` : "";
  });
  return { ...buscarConferencia(db, id), aviso };
}

export function estornar(db, id, { lancamentoId, chave }, usuario) {
  if (!/^[\w-]{16,64}$/.test(String(chave ?? ""))) throw new Falha(422, "Estorno sem identificação.");
  transacao(db, () => {
    const conferencia = exigir(db, id, ["em_andamento"], "A contagem já foi encerrada.");
    const original = db.prepare("SELECT l.*, d.sku, d.unidade FROM lancamentos l JOIN produtos d ON d.id = l.produto_id WHERE l.id = ? AND l.conferencia_id = ?").get(Number(lancamentoId) || 0, id);
    if (!original) throw new Falha(404, "Lançamento não encontrado nesta conferência.");
    if (original.estorna_id) throw new Falha(422, "Um estorno não pode ser estornado. Lance a quantidade de novo.");
    if (db.prepare("SELECT 1 FROM lancamentos WHERE estorna_id = ?").get(original.id)) throw new Falha(409, "Este lançamento já foi estornado.");
    db.prepare("INSERT INTO lancamentos (conferencia_id, produto_id, quantidade, usuario_id, criado_em, chave, estorna_id) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(id, original.produto_id, -original.quantidade, usuario.id, agora(), chave, original.id);
    anotar(db, conferencia, usuario, `Estornou ${formatarQuantidade(original.quantidade)} ${original.unidade} de ${original.sku}`);
    desfazerTrocasDo(db, conferencia, { id: original.produto_id, sku: original.sku }, usuario);
  });
  return buscarConferencia(db, id);
}

/** Mudou a contagem de um produto: a troca confirmada com a quantidade antiga deixa de valer. */
function desfazerTrocasDo(db, conferencia, produto, usuario) {
  const { changes } = db.prepare("UPDATE associacoes SET desfeita_em = ? WHERE conferencia_id = ? AND desfeita_em IS NULL AND (esperado_id = ? OR recebido_id = ?)").run(agora(), conferencia.id, produto.id, produto.id);
  if (changes) registrar(db, usuario, `Troca com ${produto.sku} desfeita porque a contagem mudou`, { pedidoId: conferencia.pedido_id, conferenciaId: conferencia.id });
}

export function associar(db, id, { esperadoId, recebidoId, quantidade, motivo }, usuario) {
  transacao(db, () => {
    const conferencia = exigir(db, id, ABERTAS, "Esta conferência já foi finalizada.");
    const itens = linhasDaConferencia(db, conferencia);
    const [falta, recebido] = [esperadoId, recebidoId].map((alvo) => itens.find((item) => item.produtoId === Number(alvo)));
    if (!falta || !recebido) throw new Falha(422, "Escolha dois produtos desta conferência.");
    if (falta.unidade !== recebido.unidade) throw new Falha(422, "Só dá para associar produtos com a mesma unidade.");
    if (!String(motivo ?? "").trim()) throw new Falha(422, "Explique como você sabe que é uma troca.");
    const milesimos = validar(() => lerQuantidade(quantidade, recebido.unidade));
    validar(() => validarTroca(itens, trocasAtivas(db, id), { esperadoId: falta.produtoId, recebidoId: recebido.produtoId, quantidade: milesimos }));
    db.prepare("INSERT INTO associacoes (conferencia_id, esperado_id, recebido_id, quantidade, motivo, usuario_id, criada_em) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(id, falta.produtoId, recebido.produtoId, milesimos, motivo.trim(), usuario.id, agora());
    anotar(db, conferencia, usuario, `Confirmou troca: ${formatarQuantidade(milesimos)} ${recebido.unidade} de ${recebido.sku} no lugar de ${falta.sku}. Motivo: ${motivo.trim()}`);
  });
  return buscarConferencia(db, id);
}

export function desassociar(db, id, trocaId, usuario) {
  transacao(db, () => {
    const conferencia = exigir(db, id, ABERTAS, "Esta conferência já foi finalizada.");
    const { changes } = db.prepare("UPDATE associacoes SET desfeita_em = ? WHERE id = ? AND conferencia_id = ? AND desfeita_em IS NULL").run(agora(), trocaId, id);
    if (!changes) throw new Falha(404, "Troca não encontrada.");
    anotar(db, conferencia, usuario, "Desfez uma troca");
  });
  return buscarConferencia(db, id);
}

/**
 * Fecha a contagem. Item sem lançamento só vira falta se a pessoa confirmar exatamente a lista que viu,
 * então ninguém transforma um esquecimento em "não veio".
 */
export function encerrar(db, id, { versao, ausentes = [], observacoes = "" }, usuario) {
  transacao(db, () => {
    const conferencia = exigir(db, id, ["em_andamento"], "A contagem já foi encerrada.");
    exigirVersao(db, conferencia, versao);
    const itens = linhasDaConferencia(db, conferencia);
    const pendentes = itens.filter((item) => item.situacao === "pendente");
    const confirmados = new Set(Array.isArray(ausentes) ? ausentes.map(Number) : []);
    if (pendentes.some((item) => !confirmados.has(item.produtoId))) {
      throw new Falha(422, "Há produtos sem lançamento. Conte ou confirme que não vieram.", { codigo: "itens_sem_lancamento", itens: pendentes });
    }
    const finais = itens.map((item) => (item.situacao === "pendente" ? { ...item, recebido: 0, diferenca: -item.esperado, situacao: "falta" } : item));
    const resumo = resumir(finais);
    const status = validar(() => statusAoEncerrar(resumo));
    db.prepare("UPDATE conferencias SET status = ?, resultado = ?, encerrada_em = ?, observacoes = ? WHERE id = ?").run(status, resumo.resultado, agora(), String(observacoes).trim(), id);
    anotar(db, conferencia, usuario, `Encerrou a contagem: ${resumo.corretos} de ${resumo.total} produtos corretos${pendentes.length ? `. Não vieram: ${pendentes.map((item) => item.sku).join(", ")}` : ""}`);
    if (status === "aprovada") finalizar(db, conferencia, finais, "aprovada", "", usuario);
  });
  return buscarConferencia(db, id);
}

export function decidir(db, id, { versao, decisao, motivo }, usuario) {
  transacao(db, () => {
    const conferencia = exigir(db, id, ["em_revisao"], "Só uma conferência em revisão pode ser decidida.");
    exigirVersao(db, conferencia, versao);
    const itens = linhasDaConferencia(db, conferencia);
    validar(() => validarDecisao(itens, decisao, motivo));
    finalizar(db, conferencia, itens, decisao, motivo.trim(), usuario);
  });
  return buscarConferencia(db, id);
}

/** Resultado, status, saldo do pedido e histórico mudam juntos, dentro da transação de quem chamou. */
function finalizar(db, conferencia, itens, decisao, motivo, usuario) {
  const jaRecebeu = Boolean(db.prepare("SELECT 1 FROM conferencias WHERE pedido_id = ? AND status = 'parcial'").get(conferencia.pedido_id));
  const gravar = db.prepare("INSERT INTO resultado_itens VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
  for (const item of itens) gravar.run(conferencia.id, item.produtoId, item.sku, item.descricao, item.unidade, item.esperado, item.recebido, item.diferenca, item.situacao);
  db.prepare("UPDATE conferencias SET status = ?, motivo = ?, decidida_por = ?, finalizada_em = ? WHERE id = ?").run(decisao, motivo, usuario.id, agora(), conferencia.id);
  db.prepare("UPDATE pedidos SET status = ?, versao = versao + 1 WHERE id = ?").run(statusDoPedido(decisao, jaRecebeu), conferencia.pedido_id);
  anotar(db, conferencia, usuario, `${{ aprovada: motivo ? "Aprovou com divergência" : "Conferência aprovada sem divergência", parcial: "Recebeu parcialmente", reprovada: "Reprovou o recebimento" }[decisao]}${motivo ? `. Motivo: ${motivo}` : ""}`);
}

export function reabrir(db, id, { versao, motivo }, usuario) {
  if (!String(motivo ?? "").trim()) throw new Falha(422, "Explique por que a contagem será refeita.");
  transacao(db, () => {
    const conferencia = exigir(db, id, ["em_revisao"], "Só uma conferência em revisão pode voltar para a contagem.");
    exigirVersao(db, conferencia, versao);
    db.prepare("UPDATE conferencias SET status = 'em_andamento', resultado = NULL, encerrada_em = NULL WHERE id = ?").run(id);
    anotar(db, conferencia, usuario, `Reabriu a contagem. Motivo: ${motivo.trim()}`);
  });
  return buscarConferencia(db, id);
}

/** Para conferência aberta por engano. Nada é apagado e nada abate o saldo. */
export function cancelar(db, id, { versao, motivo }, usuario) {
  if (!String(motivo ?? "").trim()) throw new Falha(422, "Explique o motivo do cancelamento.");
  transacao(db, () => {
    const conferencia = exigir(db, id, ABERTAS, "Esta conferência já foi finalizada.");
    exigirVersao(db, conferencia, versao);
    const jaRecebeu = Boolean(db.prepare("SELECT 1 FROM conferencias WHERE pedido_id = ? AND status = 'parcial'").get(conferencia.pedido_id));
    db.prepare("UPDATE conferencias SET status = 'cancelada', resultado = NULL, motivo = ?, decidida_por = ?, finalizada_em = ? WHERE id = ?").run(motivo.trim(), usuario.id, agora(), id);
    db.prepare("UPDATE pedidos SET status = ?, versao = versao + 1 WHERE id = ?").run(statusDoPedido("reprovada", jaRecebeu), conferencia.pedido_id);
    anotar(db, conferencia, usuario, `Cancelou a conferência. Motivo: ${motivo.trim()}`);
  });
  return buscarConferencia(db, id);
}

export function visaoGeral(db) {
  const contar = (sql) => db.prepare(`SELECT COUNT(*) total FROM ${sql}`).get().total;
  return {
    aguardando: contar("pedidos WHERE status IN ('aguardando', 'parcialmente_recebido')"),
    emAndamento: contar("conferencias WHERE status = 'em_andamento'"),
    emRevisao: contar("conferencias WHERE status = 'em_revisao'"),
    aprovadas: contar("conferencias WHERE status = 'aprovada'"),
    comDivergencia: contar("conferencias WHERE resultado = 'com_divergencia'"),
  };
}
