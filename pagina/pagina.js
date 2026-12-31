// Usa as mesmas regras do servidor. Sem fetch e sem armazenamento: nada do que se digita aqui é guardado.
import { comparar, resumir, sugerirTrocas } from "./regras/conferencia.js";
import { lerQuantidade } from "./regras/quantidade.js";
import { comSinal, el, plural, quantidade, situacao, tabela } from "./ui.js";

const produtos = [["CX-A", "Caixa A", 15, "14"], ["CX-B", "Caixa B", 20, "22"], ["FT-C", "Fita C", 100, "100"], ["PR-D", "Produto D", 0, "1"]]
  .map(([sku, descricao, pedido, recebido]) => ({
    produtoId: sku, sku, descricao, unidade: "un", quantidade: pedido * 1000,
    entrada: el("input", { value: recebido, inputmode: "numeric", autocomplete: "off", "aria-label": `Recebido de ${descricao}` }),
    diferenca: el("span"), situacao: el("span"),
  }));
const placar = document.getElementById("placar");
const troca = document.getElementById("troca");

function comparacao() {
  const contados = [];
  let invalido = "";
  for (const produto of produtos) {
    const texto = produto.entrada.value.trim();
    produto.entrada.removeAttribute("aria-invalid");
    if (!texto || Number(texto) === 0) continue;
    try {
      contados.push({ ...produto, quantidade: lerQuantidade(texto, produto.unidade) });
    } catch (erro) {
      invalido = `${produto.descricao}: ${erro.message}`;
      produto.entrada.setAttribute("aria-invalid", "true");
    }
  }
  const linhas = comparar(produtos.filter((produto) => produto.quantidade), contados, { encerrada: true });
  for (const produto of produtos) {
    const linha = linhas.find((item) => item.sku === produto.sku);
    const valido = linha && !produto.entrada.hasAttribute("aria-invalid");
    produto.diferenca.textContent = valido ? comSinal(linha.diferenca) : "–";
    produto.situacao.replaceChildren(valido ? situacao(linha.situacao) : produto.entrada.hasAttribute("aria-invalid") ? "Quantidade inválida" : "Não veio, e ninguém pediu");
  }
  const resumo = resumir(linhas);
  placar.classList.toggle("divergente", Boolean(invalido || resumo.divergencias));
  placar.replaceChildren(el("strong", {}, invalido || (resumo.divergencias ? plural(resumo.divergencias, "divergência", "divergências") : "Tudo certo")), invalido ? "" : ` em ${plural(resumo.total, "produto", "produtos")}`);
  const [pista] = invalido ? [] : sugerirTrocas(linhas);
  troca.hidden = !pista;
  troca.textContent = pista ? `${pista.recebidoId} pode ter vindo no lugar de ${pista.esperadoId}. No sistema, uma pessoa confirma a troca e explica como sabe. A falta continua no relatório.` : "";
}

document.getElementById("comparacao").append(tabela("Comparação entre esperado e recebido",
  [{ titulo: "Produto" }, { titulo: "Esperado", numero: true }, { titulo: "Recebido", numero: true }, { titulo: "Diferença", numero: true }, { titulo: "Situação" }],
  produtos.map((produto) => ({ celulas: [el("span", { class: "produto" }, el("strong", {}, produto.descricao), el("small", {}, produto.sku)), quantidade(produto.quantidade, "un"), produto.entrada, produto.diferenca, produto.situacao] })),
  { classe: "comparacao" }));
for (const { entrada } of produtos) entrada.addEventListener("input", comparacao);
comparacao();
