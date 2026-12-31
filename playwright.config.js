import { defineConfig } from "@playwright/test";

// Cada navegador tem o próprio servidor, com um banco em memória: um não vê os pedidos do outro.
const navegadores = ["chromium", "firefox", "webkit"].map((nome, i) => ({ nome, porta: 8111 + i }));

export default defineConfig({
  testDir: "testes/navegador",
  forbidOnly: Boolean(process.env.CI),
  workers: 3,
  reporter: "list",
  use: { locale: "pt-BR", timezoneId: "America/Sao_Paulo", reducedMotion: "reduce" },
  webServer: navegadores.map(({ porta }) => ({
    command: "node servidor/index.js --demonstracao",
    url: `http://127.0.0.1:${porta}`,
    env: { PORT: String(porta), CLARITY_BANCO: ":memory:" },
  })),
  projects: navegadores.map(({ nome, porta }) => ({ name: nome, use: { browserName: nome, baseURL: `http://127.0.0.1:${porta}` } })),
});
