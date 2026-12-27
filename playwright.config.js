import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: { baseURL: "http://127.0.0.1:8111", locale: "pt-BR", reducedMotion: "reduce" },
  webServer: { command: "npx http-server -s -c-1 -a 127.0.0.1 -p 8111 .", url: "http://127.0.0.1:8111" },
  projects: ["chromium", "firefox", "webkit"].map((browserName) => ({ name: browserName, use: { browserName } })),
});
