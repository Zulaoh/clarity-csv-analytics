import { lerPedidos, lerProdutos } from "../publico/regras/importacao.js";
import { UNIDADES } from "../publico/regras/quantidade.js";
import { transacao } from "./banco.js";
import { Falha, validar } from "./falha.js";
import { registrar } from "./historico.js";
import { acharOuCriarProduto, buscarProduto, inserirPedido } from "./pedidos.js";

const texto = (dados) => {
  if (typeof dados?.texto !== "string") throw new Falha(422, "Envie o conteúdo do arquivo.");
  return dados.texto;
};
function conferirCatalogo(db, itens, erros) {
  for (const item of itens) {
    const produto = buscarProduto(db, item.sku);
    if (produto && UNIDADES[item.unidade] && produto.unidade !== item.unidade) erros.push({ linha: item.linha, mensagem: `O SKU ${item.sku} está cadastrado em "${produto.unidade}", não em "${item.unidade}".` });
    item.novo = !produto;
  }
}
const recusar = (erros) => {
  if (erros.length) throw new Falha(422, "O arquivo tem erros. Nada foi importado.", { erros });
};

/** Sem `confirmar`, só devolve a prévia. Com ele, relê e valida tudo de novo antes de gravar. */
export function importarPedidos(db, dados, usuario) {
  return transacao(db, () => {
    const { pedidos, erros } = validar(() => lerPedidos(texto(dados)));
    // Dois itens do mesmo SKU em pedidos diferentes precisam concordar na unidade.
    const unidades = new Map();
    for (const pedido of pedidos) {
      conferirCatalogo(db, pedido.itens, erros);
      for (const item of pedido.itens) {
        const outra = unidades.get(item.sku);
        if (outra && item.unidade !== outra.unidade) erros.push({ linha: item.linha, mensagem: `O SKU ${item.sku} aparece em "${outra.unidade}" na linha ${outra.linha}.` });
        else if (!outra) unidades.set(item.sku, item);
      }
      if (db.prepare("SELECT 1 FROM pedidos p JOIN fornecedores f ON f.id = p.fornecedor_id WHERE f.nome = ? AND p.numero = ?").get(pedido.fornecedor, pedido.numero)) {
        erros.push({ linha: pedido.linha, mensagem: `O pedido ${pedido.numero} de ${pedido.fornecedor} já existe.` });
      }
    }
    erros.sort((a, b) => a.linha - b.linha);
    if (!dados.confirmar) return { pedidos, erros };
    recusar(erros);
    for (const pedido of pedidos) inserirPedido(db, { ...pedido, itens: pedido.itens.map((item) => ({ ...item, milesimos: item.quantidade })) }, usuario, ", importado de CSV");
    return { importados: pedidos.length };
  });
}

export function importarProdutos(db, dados, usuario) {
  return transacao(db, () => {
    const { produtos, erros } = validar(() => lerProdutos(texto(dados)));
    conferirCatalogo(db, produtos, erros);
    erros.sort((a, b) => a.linha - b.linha);
    if (!dados.confirmar) return { produtos, erros };
    recusar(erros);
    const novos = produtos.filter((item) => item.novo);
    for (const item of novos) acharOuCriarProduto(db, item);
    if (novos.length) registrar(db, usuario, `Importou ${novos.length} ${novos.length === 1 ? "produto" : "produtos"} de CSV`);
    return { importados: novos.length, existentes: produtos.length - novos.length };
  });
}
