import { readFile } from "node:fs/promises";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test as base } from "@playwright/test";

const test = base.extend({
  page: async ({ page }, use) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/estoque/");
    await expect(page.locator("#headline")).toContainText("abaixo do mínimo");
    await use(page);
    expect(errors).toEqual([]);
  },
});
const csv = (name, text, encoding = "utf8") => ({ name, mimeType: "text/csv", buffer: Buffer.from(text, encoding) });

test("lê uma planilha brasileira em Windows-1252 e exporta a reposição", async ({ page }) => {
  await page.locator("#file-input").setInputFiles(csv("estoque.csv", "Item;Depósito;Saldo;Mínimo;Preço unitário\nParafuso;Maringá;500;1.500;0,25\nPorca;Maringá;90;40;0,10\nParafuso;Londrina;2.600;1.000;0,25\n", "latin1"));
  await expect(page.locator("#headline")).toHaveText("1 de 3 itens abaixo do mínimo");
  await expect(page.locator("#subline")).toContainText("250,00");
  await expect(page.locator("#levels")).toContainText("Londrina tem 1.600 acima do mínimo");
  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exportar reposição" }).click();
  const report = await readFile(await (await waiting).path(), "utf8");
  expect(report.split(/\r?\n/)[1]).toMatch(/^"Parafuso";"Maringá";"500";"1500";"1000"/);
});

test("combina filtros e recusa um arquivo quebrado sem perder o atual", async ({ page }) => {
  await page.getByLabel("Só abaixo do mínimo").check();
  const before = await page.locator("#table-count").textContent();
  await page.locator("#depots button").first().click();
  await expect(page.locator("#table-count")).not.toHaveText(before);
  await page.getByRole("button", { name: /^Remover filtro/ }).click();
  await expect(page.locator("#table-count")).toHaveText(before);
  await page.locator("#file-input").setInputFiles(csv("ruim.csv", 'a,b\n"1,2\n'));
  await expect(page.locator("#toasts p")).toHaveCount(1);
  await expect(page.locator("#table-count")).toHaveText(before);
});

test("o navegador recusa enviar dados para fora", async ({ page }) => {
  let sent = false;
  await page.route("https://example.com/**", (route) => { sent = true; return route.fulfill({ body: "" }); });
  const blocked = await page.evaluate(() => fetch("https://example.com/", { method: "POST", body: "saldo", mode: "no-cors" }).then(() => false, () => true));
  expect(blocked).toBe(true);
  expect(sent).toBe(false);
});

for (const colorScheme of ["light", "dark"]) {
  test(`acessibilidade e largura de celular, tema ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    const check = async () => {
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
    };
    await check();
    await page.setViewportSize({ width: 360, height: 740 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
    await page.getByRole("button", { name: "Filtrar por coluna" }).click();
    await check();
  });
}
