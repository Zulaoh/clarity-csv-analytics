import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import express from "express";

let servidor;
let endereco;
test.beforeAll(async () => {
  // No GitHub Pages a página fica em uma subpasta: caminhos absolutos quebrariam lá.
  await new Promise((pronto) => { servidor = express().use("/clarity-csv-analytics", express.static("_site")).listen(0, "127.0.0.1", pronto); });
  endereco = `http://127.0.0.1:${servidor.address().port}/clarity-csv-analytics/`;
});
test.afterAll(() => servidor.close());

test("a página pública compara com as mesmas regras e não quebra no celular", async ({ page }) => {
  const falhas = [];
  page.on("pageerror", (erro) => falhas.push(erro.message));
  page.on("response", (resposta) => { if (resposta.status() >= 400) falhas.push(resposta.url()); });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(endereco);
  await expect(page.locator("#placar")).toHaveText("3 divergências em 4 produtos");
  await expect(page.locator("#troca")).toContainText("PR-D pode ter vindo no lugar de CX-A");
  await page.getByLabel("Recebido de Caixa A").fill("15");
  await page.getByLabel("Recebido de Caixa B").fill("20");
  await page.getByLabel("Recebido de Produto D").fill("0");
  await expect(page.locator("#placar")).toHaveText("Tudo certo em 3 produtos");
  await page.getByLabel("Recebido de Caixa A").fill("abc");
  await expect(page.locator("#placar")).toContainText("não é uma quantidade");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).analyze()).violations.map((violacao) => violacao.id)).toEqual([]);
  await page.getByRole("link", { name: "Análise de estoque" }).click();
  await expect(page.locator("#headline")).toContainText("abaixo do mínimo");
  expect(falhas).toEqual([]);
});
