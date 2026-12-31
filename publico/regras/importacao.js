import { detectDecimal, parseCsv } from "./csv.js";
import { UNIDADES, lerQuantidade, normalizarSku } from "./quantidade.js";

const COLUNAS = {
  numero: ["numero_pedido", "pedido", "numero"],
  fornecedor: ["fornecedor"],
  sku: ["sku", "codigo", "codigo_produto"],
  descricao: ["descricao", "produto"],
  unidade: ["unidade", "un", "unidade_medida"],
  quantidade: ["quantidade", "qtd", "qtde"],
};
const simples = (texto) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "_");
const LIMITE = 5000;
const emOrdem = (erros) => erros.sort((a, b) => a.linha - b.linha);

/** Lê o arquivo e acha as colunas. Coluna que falta interrompe a leitura; o resto vira erro por linha. */
function abrir(texto, obrigatorias) {
  const csv = parseCsv(texto);
  const colunas = {};
  for (const campo of Object.keys(COLUNAS)) colunas[campo] = csv.headers.find((nome) => COLUNAS[campo].includes(simples(nome)));
  const faltam = obrigatorias.filter((campo) => !colunas[campo]).map((campo) => COLUNAS[campo][0]);
  if (faltam.length) throw new Error(`Falta a coluna ${faltam.join(", ")}. O arquivo tem: ${csv.headers.join(", ")}.`);
  if (csv.records.length > LIMITE) throw new Error(`O arquivo passa de ${LIMITE} linhas. Divida em partes menores.`);
  const erros = [];
  const linhas = csv.records.map((registro, i) => {
    const linha = csv.lines[i];
    const erro = (mensagem) => erros.push({ linha, mensagem });
    if (csv.widths[i] !== csv.headerWidth) erro(`A linha tem ${csv.widths[i]} colunas e o cabeçalho tem ${csv.headerWidth}.`);
    const valor = (campo) => (colunas[campo] ? registro[colunas[campo]] : "");
    const sku = normalizarSku(valor("sku"));
    if (!sku) erro("O SKU está vazio.");
    // O Excel troca códigos longos por notação científica e perde dígitos: não há como recuperar.
    if (/^\d+([.,]\d+)?E\+\d+$/.test(sku)) erro(`O SKU "${sku}" foi alterado pelo Excel. Formate a coluna como texto e exporte de novo.`);
    const unidade = valor("unidade").toLowerCase();
    if (!UNIDADES[unidade]) erro(`Unidade "${unidade}" desconhecida. Use ${Object.keys(UNIDADES).join(", ")}.`);
    if (!valor("descricao")) erro("A descrição está vazia.");
    return { linha, erro, valor, item: { linha, sku, descricao: valor("descricao"), unidade } };
  });
  // Só a coluna de quantidade decide: "Etiqueta 10.5" na descrição não diz nada sobre "1.500" kg.
  const decimal = colunas.quantidade && detectDecimal(csv.records.map((registro) => ({ quantidade: registro[colunas.quantidade] })), csv.delimiter);
  return { linhas, erros, decimal };
}

export function lerProdutos(texto) {
  const { linhas, erros } = abrir(texto, ["sku", "descricao", "unidade"]);
  const vistos = new Map();
  for (const { item, erro } of linhas) {
    if (vistos.has(item.sku)) erro(`O SKU ${item.sku} já apareceu na linha ${vistos.get(item.sku)}.`);
    else vistos.set(item.sku, item.linha);
  }
  return { produtos: linhas.map(({ item }) => item), erros: emOrdem(erros) };
}

/** Uma linha por item. Linhas com o mesmo fornecedor e número formam um pedido. */
export function lerPedidos(texto) {
  const { linhas, erros, decimal } = abrir(texto, ["numero", "fornecedor", "sku", "descricao", "unidade", "quantidade"]);
  const pedidos = new Map();
  for (const { item, erro, valor } of linhas) {
    const [numero, fornecedor] = [valor("numero"), valor("fornecedor")];
    if (!numero) erro("O número do pedido está vazio.");
    if (!fornecedor) erro("O fornecedor está vazio.");
    if (UNIDADES[item.unidade]) {
      try {
        const texto = valor("quantidade");
        if (!decimal && UNIDADES[item.unidade].fracao && /^(?!0)\d{1,3}[.,]\d{3}$/.test(texto)) throw new Error(`"${texto}" é ambíguo: pode ser milhar ou fração. Separe o arquivo com ponto e vírgula ou escreva sem o separador de milhar.`);
        item.quantidade = lerQuantidade(texto, item.unidade, decimal);
      } catch (falha) { erro(falha.message); }
    }
    const chave = JSON.stringify([fornecedor.toLowerCase(), numero]);
    const pedido = pedidos.get(chave) ?? { numero, fornecedor, linha: item.linha, itens: [] };
    pedidos.set(chave, pedido);
    const repetido = pedido.itens.find((outro) => outro.sku === item.sku);
    if (repetido && item.sku) erro(`O SKU ${item.sku} já está no pedido ${numero}, na linha ${repetido.linha}. Some as quantidades em uma linha só.`);
    pedido.itens.push(item);
  }
  return { pedidos: [...pedidos.values()], erros: emOrdem(erros) };
}
