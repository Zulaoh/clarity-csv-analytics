import { readFile } from "node:fs/promises";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test as base } from "@playwright/test";

const test = base.extend({
  entrar: async ({ browser, baseURL }, use) => {
    const erros = [];
    const contextos = [];
    await use(async (login, opcoes = {}) => {
      const contexto = await browser.newContext({ baseURL, locale: "pt-BR", reducedMotion: "reduce", ...opcoes });
      contextos.push(contexto);
      const pagina = await contexto.newPage();
      pagina.on("pageerror", (erro) => erros.push(erro.message));
      await pagina.goto("/");
      await pagina.getByLabel("Usuário").fill(login);
      await pagina.getByLabel("Senha").fill("demonstracao");
      await pagina.keyboard.press("Enter");
      await expect(pagina.getByRole("navigation")).toBeVisible();
      return pagina;
    });
    for (const contexto of contextos) await contexto.close();
    expect(erros).toEqual([]);
  },
});

let sequencia = 0;
async function criarPedido(pagina, itens = [["CX-A", "15"], ["CX-B", "20"], ["FT-C", "100"]]) {
  const numero = `T${test.info().parallelIndex}${test.info().workerIndex}-${Date.now() % 1e6}-${++sequencia}`;
  await pagina.goto("/#/pedidos/novo");
  await pagina.getByLabel("Número do pedido").fill(numero);
  await pagina.getByLabel("Fornecedor").fill("Fornecedor de Teste");
  for (const [i, [sku, quantidade]] of itens.entries()) {
    if (i) await pagina.getByRole("button", { name: "Adicionar produto" }).click();
    await pagina.getByLabel("SKU").nth(i).fill(sku);
    await pagina.getByLabel("Quantidade").nth(i).fill(quantidade);
  }
  await pagina.getByRole("button", { name: "Salvar e liberar" }).click();
  await expect(pagina.getByRole("heading", { name: `Pedido ${numero}` })).toBeVisible();
  return numero;
}
async function lancar(pagina, sku, quantidade) {
  await expect(pagina.getByLabel("SKU")).toBeFocused();
  await pagina.keyboard.type(sku);
  await pagina.keyboard.press("Enter");
  await expect(pagina.getByLabel("Quantidade")).toBeFocused();
  await pagina.keyboard.type(quantidade);
  await pagina.keyboard.press("Enter");
}
const linha = (pagina, sku) => pagina.locator(`.comparacao tr[data-id="${sku}"]`);

test("fluxo completo só pelo teclado: contar, revisar, associar, decidir e exportar", async ({ entrar }) => {
  const pagina = await entrar("ana");
  const numero = await criarPedido(pagina);
  await pagina.getByRole("button", { name: "Iniciar conferência" }).click();
  await lancar(pagina, "cx-a", "14");
  await expect(linha(pagina, "CX-A")).toContainText("Falta");
  await lancar(pagina, "CX-B", "22");
  await expect(linha(pagina, "CX-B")).toContainText("+2");
  await lancar(pagina, "PR-D", "1");
  await expect(linha(pagina, "PR-D")).toContainText("Não solicitado");
  await lancar(pagina, "FT-C", "100");
  await expect(linha(pagina, "FT-C")).toContainText("Correto");
  await expect(pagina.locator(".placar")).toHaveText("3 divergências em 4 produtos");

  await pagina.getByRole("button", { name: "Encerrar contagem" }).click();
  await pagina.getByRole("dialog").getByRole("button", { name: "Encerrar contagem" }).click();
  await expect(pagina.getByRole("heading", { name: `Recebimento do pedido ${numero}` })).toBeVisible();

  await pagina.getByRole("button", { name: "Associar como troca" }).click();
  await pagina.getByLabel("Como você sabe?").fill("A nota cita a substituição");
  await pagina.getByRole("button", { name: "Confirmar troca" }).click();
  await expect(pagina.getByText("Troca confirmada:")).toBeVisible();

  await pagina.getByLabel(/Aprovar com divergência/).check();
  await pagina.getByLabel("Motivo").fill("Fornecedor vai creditar a diferença");
  await pagina.getByRole("button", { name: "Registrar decisão" }).click();
  await expect(pagina.locator(".cabecalho .status")).toHaveText("Aprovada com divergência");
  await expect(linha(pagina, "CX-A")).toContainText("−1");

  const espera = pagina.waitForEvent("download");
  await pagina.getByRole("link", { name: "Exportar CSV" }).click();
  const csv = await readFile(await (await espera).path(), "utf8");
  expect(csv).toContain(`"${numero}";"Fornecedor de Teste"`);
  expect(csv).toContain('"Falta";"1 de PR-D no lugar de CX-A"');
  await pagina.emulateMedia({ media: "print" });
  await expect(pagina.getByRole("navigation")).toBeHidden();
  await expect(linha(pagina, "CX-B")).toBeVisible();
});

test("duas pessoas contam juntas e o operador não decide", async ({ entrar }) => {
  const [ana, bruno] = [await entrar("ana"), await entrar("bruno")];
  await criarPedido(bruno, [["CX-A", "15"]]);
  await bruno.getByRole("button", { name: "Iniciar conferência" }).click();
  await expect(bruno.getByLabel("SKU")).toBeFocused();
  await ana.goto(bruno.url());
  await expect(ana.getByLabel("SKU")).toBeFocused();
  await ana.keyboard.type("CX");
  await lancar(bruno, "CX-A", "14");
  await expect(linha(ana, "CX-A")).toContainText("14 un", { timeout: 8000 });
  await expect(ana.getByLabel("SKU"), "a atualização não apaga o que Ana digitava").toHaveValue("CX");
  await bruno.getByRole("button", { name: "Encerrar contagem" }).click();
  await bruno.getByRole("dialog").getByRole("button", { name: "Encerrar contagem" }).click();
  await expect(bruno.getByText("Um responsável precisa decidir")).toBeVisible();
  await expect(bruno.getByRole("button", { name: "Registrar decisão" })).toHaveCount(0);
  await expect(ana.getByRole("button", { name: "Registrar decisão" })).toBeVisible({ timeout: 8000 });
});

test("SKU desconhecido pede descrição, quantidade inválida é explicada e ausência é confirmada", async ({ entrar }) => {
  const pagina = await entrar("ana");
  await criarPedido(pagina, [["CX-A", "15"], ["CX-B", "20"]]);
  await pagina.getByRole("button", { name: "Iniciar conferência" }).click();
  await lancar(pagina, "CX-A", "1,5");
  await expect(pagina.getByRole("alert")).toContainText("não aceita fração");
  await pagina.getByLabel("Quantidade").fill("15");
  await pagina.keyboard.press("Enter");
  await expect(linha(pagina, "CX-A")).toContainText("Correto");
  const novo = `NOVO-${test.info().project.name}`.toUpperCase();
  await lancar(pagina, novo, "2");
  await expect(pagina.getByLabel("Descrição")).toBeFocused();
  await pagina.getByLabel("Descrição").fill("Produto sem cadastro");
  await pagina.getByRole("button", { name: "Lançar" }).click();
  await expect(linha(pagina, novo)).toContainText("Não solicitado");
  await pagina.getByRole("button", { name: `Estornar 2 un de ${novo}` }).click();
  await expect(linha(pagina, novo)).toHaveCount(0);
  await pagina.getByRole("button", { name: "Encerrar contagem" }).click();
  await expect(pagina.getByRole("dialog")).toContainText("Caixa B (CX-B), esperado 20 un");
  await pagina.getByRole("button", { name: "Não vieram, encerrar" }).click();
  await expect(linha(pagina, "CX-B")).toContainText("−20");
});

test("se a rede cai depois de salvar, tentar de novo não conta duas vezes", async ({ entrar }) => {
  const pagina = await entrar("ana");
  await criarPedido(pagina, [["CX-A", "15"]]);
  await pagina.getByRole("button", { name: "Iniciar conferência" }).click();
  await expect(pagina.getByLabel("SKU")).toBeFocused();
  let perdidas = 0;
  await pagina.route("**/lancamentos", async (rota) => {
    if (perdidas++) return rota.continue();
    await rota.fetch();
    await rota.abort();
  });
  await lancar(pagina, "CX-A", "15");
  await expect(pagina.getByRole("alert")).toContainText("Sem conexão");
  await pagina.getByRole("button", { name: "Lançar" }).click();
  await expect(pagina.getByText("Não contei de novo")).toBeVisible();
  await expect(linha(pagina, "CX-A")).toContainText("Correto");
});

test("importa pedidos com prévia e mostra as linhas com erro", async ({ entrar }) => {
  const pagina = await entrar("bruno");
  await pagina.goto("/#/importar/pedidos");
  await pagina.getByLabel("Arquivo CSV").setInputFiles("publico/exemplos/pedidos-com-erros.csv");
  await expect(pagina.getByRole("heading", { name: "3 erros impedem a importação" })).toBeVisible();
  await expect(pagina.locator(".erros-csv li").first()).toHaveText('Linha 2 "quinze" não é uma quantidade.');
  await expect(pagina.getByRole("button", { name: /^Importar \d/ })).toHaveCount(0);
  await pagina.getByLabel("Arquivo CSV").setInputFiles("publico/exemplos/pedidos-exemplo.csv");
  await pagina.getByRole("button", { name: "Importar 2 pedidos" }).click();
  await expect(pagina.getByRole("link", { name: "7001" })).toBeVisible();
  await expect(pagina.getByRole("link", { name: "7002" })).toBeVisible();
});

test("filtros ficam no endereço e funcionam ao recarregar", async ({ entrar }) => {
  const pagina = await entrar("ana");
  await pagina.goto("/#/historico");
  await pagina.getByLabel("Situação").selectOption("reprovada");
  await expect(pagina).toHaveURL(/status=reprovada/);
  await expect(pagina.getByRole("link", { name: "Pedido 4499, conferência 1" })).toBeVisible();
  await expect(pagina.getByRole("link", { name: "Pedido 4497, conferência 1" })).toHaveCount(0);
  await pagina.reload();
  await expect(pagina.getByLabel("Situação")).toHaveValue("reprovada");
});

test("sair da tela descarta a busca pendente e fecha o diálogo", async ({ entrar }) => {
  const pagina = await entrar("ana");
  await pagina.goto("/#/pedidos");
  await pagina.getByRole("searchbox").pressSequentially("4501");
  await pagina.evaluate(() => { location.hash = "#/historico"; });
  await expect(pagina.getByRole("heading", { name: "Histórico de conferências" })).toBeVisible();
  await pagina.waitForTimeout(300);
  await expect(pagina).toHaveURL(/#\/historico$/);
  await pagina.goto("/#/pedidos/5");
  await pagina.getByRole("button", { name: "Cancelar pedido" }).click();
  await expect(pagina.getByRole("dialog")).toBeVisible();
  await pagina.goBack();
  await expect(pagina.getByRole("dialog")).toHaveCount(0);
});

test("pedido salvo cuja liberação falhou não é criado de novo", async ({ entrar }) => {
  const pagina = await entrar("ana");
  await pagina.route("**/liberar", (rota) => rota.abort());
  await criarPedido(pagina, [["CX-A", "15"]]);
  await expect(pagina.getByText(/Ficou como rascunho/)).toBeVisible();
  await expect(pagina.getByRole("button", { name: "Liberar para conferência" })).toBeVisible();
});

for (const colorScheme of ["light", "dark"]) {
  test(`acessibilidade e largura de celular, tema ${colorScheme}`, async ({ entrar }) => {
    test.slow();
    const pagina = await entrar("ana", { colorScheme });
    const problemas = [];
    for (const largura of [1280, 360]) {
      await pagina.setViewportSize({ width: largura, height: 800 });
      for (const rota of ["", "pedidos", "pedidos/novo", "pedidos/2", "conferencias/2", "conferencias/4", "historico", "importar/pedidos", "produtos", "equipe"]) {
        await pagina.goto(`/#/${rota}`);
        await expect(pagina.locator("main:not([aria-busy]) h1")).toBeVisible();
        const { violations } = await new AxeBuilder({ page: pagina }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
        problemas.push(...violations.map((v) => `${rota} ${largura} ${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`));
        const sobra = await pagina.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (sobra > 0) problemas.push(`${rota} ${largura} passa ${sobra}px da tela`);
      }
    }
    expect(problemas).toEqual([]);
  });
}
