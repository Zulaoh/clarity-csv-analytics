import { UNIDADES, lerQuantidade, normalizarSku } from "../publico/regras/quantidade.js";
import { STATUS_PEDIDO } from "../publico/regras/conferencia.js";
import { agora, transacao } from "./banco.js";
import { Falha, validar } from "./falha.js";
import { conferirVersao, historicoDoPedido, registrar } from "./historico.js";

const LISTA = `SELECT p.id, p.numero, f.nome fornecedor, p.status, p.criado_em criadoEm, p.versao,
    (SELECT COUNT(*) FROM pedido_itens i WHERE i.pedido_id = p.id) itens,
    (SELECT c.id FROM conferencias c WHERE c.pedido_id = p.id AND c.status IN ('em_andamento', 'em_revisao')) conferenciaAberta
  FROM pedidos p JOIN fornecedores f ON f.id = p.fornecedor_id`;

export function listarPedidos(db, { busca = "", status = "" } = {}) {
  const termo = `%${String(busca).trim()}%`;
  // A busca também olha os produtos: quem está na doca às vezes só tem a caixa na mão.
  // "a_conferir" é a fila: tudo que ainda espera mercadoria, do mais antigo para o mais novo.
  const fila = status === "a_conferir";
  if (fila) status = "";
  return db.prepare(`${LISTA} WHERE (? = '' OR p.status = ?) ${fila ? "AND p.status IN ('aguardando', 'parcialmente_recebido')" : ""}
      AND (p.numero LIKE ? OR f.nome LIKE ? OR EXISTS (SELECT 1 FROM pedido_itens i JOIN produtos d ON d.id = i.produto_id
        WHERE i.pedido_id = p.id AND (d.sku LIKE ? OR d.descricao LIKE ?)))
      ORDER BY p.id ${fila ? "ASC" : "DESC"} LIMIT 200`).all(status, status, termo, termo, termo, termo);
}

/** Itens com o que ainda falta chegar: só conferências aceitas abatem o saldo. */
export function saldos(db, pedidoId) {
  return db.prepare(`SELECT i.produto_id produtoId, d.sku, d.descricao, d.unidade, i.quantidade pedido,
      COALESCE((SELECT SUM(r.recebido) FROM resultado_itens r JOIN conferencias c ON c.id = r.conferencia_id
        WHERE c.pedido_id = i.pedido_id AND r.produto_id = i.produto_id AND c.status IN ('aprovada', 'parcial')), 0) recebido
    FROM pedido_itens i JOIN produtos d ON d.id = i.produto_id WHERE i.pedido_id = ? ORDER BY d.sku`).all(pedidoId);
}

export function buscarPedido(db, id) {
  const pedido = db.prepare(`SELECT p.id, p.numero, f.nome fornecedor, p.status, p.observacoes, p.criado_em criadoEm, p.versao
    FROM pedidos p JOIN fornecedores f ON f.id = p.fornecedor_id WHERE p.id = ?`).get(id);
  if (!pedido) throw new Falha(404, "Pedido não encontrado.");
  const conferencias = db.prepare(`SELECT c.id, c.numero, c.status, c.resultado, c.iniciada_em iniciadaEm, c.finalizada_em finalizadaEm, u.nome responsavel
    FROM conferencias c JOIN usuarios u ON u.id = c.responsavel_id WHERE c.pedido_id = ? ORDER BY c.numero DESC`).all(id);
  return { ...pedido, itens: saldos(db, id), conferencias, historico: historicoDoPedido(db, id) };
}

function acharOuCriarFornecedor(db, nome) {
  nome = String(nome ?? "").trim();
  if (!nome) throw new Falha(422, "Informe o fornecedor.");
  const achado = db.prepare("SELECT id FROM fornecedores WHERE nome = ?").get(nome);
  return achado?.id ?? Number(db.prepare("INSERT INTO fornecedores (nome) VALUES (?)").run(nome).lastInsertRowid);
}

export const buscarProduto = (db, sku) => db.prepare("SELECT id, sku, descricao, unidade FROM produtos WHERE sku = ?").get(normalizarSku(sku));

export function acharOuCriarProduto(db, { sku, descricao, unidade }) {
  sku = normalizarSku(sku);
  if (!sku) throw new Falha(422, "Informe o SKU.");
  const achado = buscarProduto(db, sku);
  if (achado) {
    if (unidade && unidade !== achado.unidade) throw new Falha(422, `O SKU ${sku} está cadastrado em "${achado.unidade}", não em "${unidade}".`);
    return achado;
  }
  descricao = String(descricao ?? "").trim();
  if (!descricao || !unidade) throw new Falha(422, `O SKU ${sku} não está cadastrado. Informe a descrição e a unidade.`, { codigo: "sku_desconhecido", sku });
  if (!UNIDADES[unidade]) throw new Falha(422, `Unidade "${unidade}" desconhecida.`);
  const { lastInsertRowid } = db.prepare("INSERT INTO produtos (sku, descricao, unidade) VALUES (?, ?, ?)").run(sku, descricao, unidade);
  return { id: Number(lastInsertRowid), sku, descricao, unidade };
}

function gravarItens(db, pedidoId, itens) {
  if (!Array.isArray(itens) || !itens.length) throw new Falha(422, "Inclua ao menos um produto.");
  const vistos = new Set();
  for (const item of itens) {
    const produto = acharOuCriarProduto(db, item);
    if (vistos.has(produto.id)) throw new Falha(422, `O SKU ${produto.sku} está repetido no pedido. Some as quantidades em uma linha só.`);
    vistos.add(produto.id);
    // Importação já entrega milésimos; o formulário entrega o texto digitado.
    const quantidade = item.milesimos ?? validar(() => lerQuantidade(item.quantidade, produto.unidade));
    db.prepare("INSERT INTO pedido_itens VALUES (?, ?, ?)").run(pedidoId, produto.id, quantidade);
  }
}

/** Precisa rodar dentro de uma transação. */
export function inserirPedido(db, { numero, fornecedor, observacoes = "", itens }, usuario, origem = "") {
  numero = String(numero ?? "").trim();
  if (!numero) throw new Falha(422, "Informe o número do pedido.");
  const fornecedorId = acharOuCriarFornecedor(db, fornecedor);
  if (db.prepare("SELECT 1 FROM pedidos WHERE fornecedor_id = ? AND numero = ?").get(fornecedorId, numero)) throw new Falha(422, `O pedido ${numero} deste fornecedor já existe.`);
  const id = Number(db.prepare("INSERT INTO pedidos (numero, fornecedor_id, observacoes, criado_em) VALUES (?, ?, ?, ?)").run(numero, fornecedorId, String(observacoes), agora()).lastInsertRowid);
  gravarItens(db, id, itens);
  registrar(db, usuario, `Criou o pedido ${numero} com ${itens.length} ${itens.length === 1 ? "produto" : "produtos"}${origem}`, { pedidoId: id });
  return id;
}
export const criarPedido = (db, dados, usuario) => buscarPedido(db, transacao(db, () => inserirPedido(db, semMilesimos(dados), usuario)));

export function editarPedido(db, id, dados, usuario) {
  transacao(db, () => {
    const pedido = exigirPedido(db, id, dados.versao, ["rascunho"], "Só um rascunho pode ser editado.");
    const numero = String(dados.numero ?? "").trim();
    if (!numero) throw new Falha(422, "Informe o número do pedido.");
    const fornecedorId = acharOuCriarFornecedor(db, dados.fornecedor);
    if (db.prepare("SELECT 1 FROM pedidos WHERE fornecedor_id = ? AND numero = ? AND id <> ?").get(fornecedorId, numero, id)) throw new Falha(422, `O pedido ${numero} deste fornecedor já existe.`);
    db.prepare("UPDATE pedidos SET numero = ?, fornecedor_id = ?, observacoes = ?, versao = versao + 1 WHERE id = ?").run(numero, fornecedorId, String(dados.observacoes ?? ""), id);
    db.prepare("DELETE FROM pedido_itens WHERE pedido_id = ?").run(id);
    gravarItens(db, id, semMilesimos(dados).itens);
    registrar(db, usuario, `Editou o pedido ${pedido.numero}`, { pedidoId: id });
  });
  return buscarPedido(db, id);
}
/** `milesimos` é interno da importação: vindo de fora, escaparia da validação da quantidade. */
const semMilesimos = (dados) => ({ ...dados, itens: Array.isArray(dados?.itens) ? dados.itens.map((item) => ({ ...item, milesimos: undefined })) : [] });

export function exigirPedido(db, id, versao, permitidos, mensagem) {
  const pedido = db.prepare("SELECT * FROM pedidos WHERE id = ?").get(id);
  if (!pedido) throw new Falha(404, "Pedido não encontrado.");
  conferirVersao(pedido.versao, versao, historicoDoPedido(db, id)[0], "este pedido");
  if (!permitidos.includes(pedido.status)) throw new Falha(409, `${mensagem} Este pedido está em: ${STATUS_PEDIDO[pedido.status]}.`);
  return pedido;
}

function mudarStatus(db, id, versao, permitidos, mensagem, status, descrever, usuario) {
  transacao(db, () => {
    const pedido = exigirPedido(db, id, versao, permitidos, mensagem);
    db.prepare("UPDATE pedidos SET status = ?, versao = versao + 1 WHERE id = ?").run(status, id);
    registrar(db, usuario, descrever(pedido), { pedidoId: id });
  });
  return buscarPedido(db, id);
}
export const liberarPedido = (db, id, { versao }, usuario) =>
  mudarStatus(db, id, versao, ["rascunho"], "Só um rascunho pode ser liberado.", "aguardando", (pedido) => `Liberou o pedido ${pedido.numero} para conferência`, usuario);

export function cancelarPedido(db, id, { versao, motivo }, usuario) {
  if (!String(motivo ?? "").trim()) throw new Falha(422, "Explique o motivo do cancelamento.");
  return mudarStatus(db, id, versao, ["rascunho", "aguardando", "parcialmente_recebido"], "Não dá para cancelar agora.", "cancelado", (pedido) => `Cancelou o pedido ${pedido.numero}: ${motivo.trim()}`, usuario);
}
