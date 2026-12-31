import { agora } from "./banco.js";
import { Falha } from "./falha.js";

export function registrar(db, usuario, descricao, { pedidoId = null, conferenciaId = null } = {}) {
  db.prepare("INSERT INTO historico (criado_em, usuario_id, pedido_id, conferencia_id, descricao) VALUES (?, ?, ?, ?, ?)")
    .run(agora(), usuario.id, pedidoId, conferenciaId, descricao);
}

const COLUNAS = `SELECT h.id, h.criado_em criadoEm, u.nome usuario, h.descricao, h.pedido_id pedidoId, h.conferencia_id conferenciaId, p.numero pedido
  FROM historico h JOIN usuarios u ON u.id = h.usuario_id LEFT JOIN pedidos p ON p.id = h.pedido_id`;

export const historicoDoPedido = (db, pedidoId) => db.prepare(`${COLUNAS} WHERE h.pedido_id = ? ORDER BY h.id DESC`).all(pedidoId);
export const historicoDaConferencia = (db, conferenciaId) => db.prepare(`${COLUNAS} WHERE h.conferencia_id = ? ORDER BY h.id DESC`).all(conferenciaId);
export const atividadesRecentes = (db) => db.prepare(`${COLUNAS} ORDER BY h.id DESC LIMIT 12`).all();

/** Quem salva precisa ter visto a versão atual. Se não viu, dizemos quem mudou em vez de sobrescrever. */
export function conferirVersao(versaoAtual, versaoVista, ultimo, coisa) {
  if (versaoAtual === Number(versaoVista)) return;
  const quem = ultimo ? `${ultimo.usuario} alterou ${coisa}` : `${coisa} mudou`;
  throw new Falha(409, `${quem} enquanto você olhava. Confira a versão atual e tente de novo.`, { codigo: "conflito" });
}
