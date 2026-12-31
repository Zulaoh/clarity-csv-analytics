import * as conferencias from "./conferencias.js";
import { transacao } from "./banco.js";
import { inserirPedido, liberarPedido } from "./pedidos.js";
import { criarUsuario, temUsuario } from "./usuarios.js";

const produto = (sku, descricao, unidade, quantidade) => ({ sku, descricao, unidade, quantidade });

/** Cenário fictício. Passa pelas mesmas funções da API, então obedece às mesmas regras. */
export async function criarDemonstracao(db) {
  if (temUsuario(db)) return;
  const ana = await criarUsuario(db, { nome: "Ana (fictícia)", login: "ana", senha: "demonstracao", papel: "responsavel" }, null);
  const bruno = await criarUsuario(db, { nome: "Bruno (fictício)", login: "bruno", senha: "demonstracao", papel: "operador" }, ana);

  let chaves = 0;
  const pedido = (numero, fornecedor, itens) => {
    const id = transacao(db, () => inserirPedido(db, { numero, fornecedor, itens }, ana));
    return liberarPedido(db, id, { versao: 1 }, ana);
  };
  const conferir = (alvo, recebidos) => {
    const { id } = conferencias.iniciarConferencia(db, alvo.id, { versao: alvo.versao }, bruno);
    for (const [sku, quantidade, descricao, unidade] of recebidos) conferencias.lancar(db, id, { sku, quantidade, descricao, unidade, chave: `demonstracao-${String(++chaves).padStart(6, "0")}` }, bruno);
    return conferencias.buscarConferencia(db, id);
  };
  const encerrar = (conferencia) => conferencias.encerrar(db, conferencia.id, { versao: conferencia.versao, ausentes: conferencia.itens.filter((item) => item.situacao === "pendente").map((item) => item.produtoId) }, bruno);

  encerrar(conferir(pedido("4497", "Embalagens Exemplo", [produto("FT-C", "Fita C", "un", "200"), produto("CX-B", "Caixa B", "un", "40")]), [["FT-C", "200"], ["CX-B", "40"]]));

  const parcial = encerrar(conferir(pedido("4498", "Papelaria Modelo", [produto("ET-10", "Etiqueta 10x15", "rolo", "100"), produto("CN-1", "Caneta marcadora", "un", "50")]), [["ET-10", "60"], ["CN-1", "50"]]));
  conferencias.decidir(db, parcial.id, { versao: parcial.versao, decisao: "parcial", motivo: "Fornecedor avisou que 40 rolos chegam na próxima entrega." }, ana);

  const recusada = encerrar(conferir(pedido("4499", "Químicos Fictícios", [produto("AL-5", "Álcool 70%", "l", "120")]), [["AL-5", "72,5"]]));
  conferencias.decidir(db, recusada.id, { versao: recusada.versao, decisao: "reprovada", motivo: "Embalagens com vazamento. A carga voltou inteira." }, ana);

  encerrar(conferir(pedido("4500", "Embalagens Exemplo", [produto("CX-A", "Caixa A", "un", "15")]), [["CX-A", "14"], ["PR-D", "1", "Produto D", "un"]]));

  pedido("4501", "Fornecedor Fictício Sul", [produto("CX-A", "Caixa A", "un", "15"), produto("CX-B", "Caixa B", "un", "20"), produto("FT-C", "Fita C", "un", "100")]);
  pedido("4502", "Químicos Fictícios", [produto("CO-1", "Cola branca", "kg", "12,5"), produto("LV-P", "Luva de proteção", "par", "80")]);
  transacao(db, () => inserirPedido(db, { numero: "4503", fornecedor: "Papelaria Modelo", itens: [produto("ET-10", "", "", "30")] }, ana));
}
