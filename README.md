# Clarity — analisar CSV de estoque sem enviar seus dados pra servidor

**A dor real:** você recebe um CSV de estoque ou movimentação — às vezes bagunçado, com colunas faltando ou valores estranhos — e precisa entender rápido o que tem ali. Só que jogar esse arquivo num site qualquer significa enviar dados da operação pra um servidor que você não controla. O Clarity resolve isso rodando **100% no seu navegador**: o arquivo é lido e analisado no seu computador, sem upload, sem login e sem servidor guardando seus dados.

**Quem usaria:** quem trabalha com estoque, logística ou operação e recebe planilha CSV de sistema, fornecedor ou outra área e precisa conferir totais, agrupar por categoria e achar problema de qualidade (campo vazio, número fora do padrão) antes de decidir qualquer coisa.

## Como usar (passo a passo, sem ajuda)

1. Abra a página do projeto no navegador (ou baixe o repositório e abra o `index.html`).
2. Arraste seu arquivo `.csv` pra área de importação — ou clique pra selecionar o arquivo. Nada é enviado: a leitura acontece localmente.
3. Confira o resumo de qualidade: quantas linhas vieram, quantas células estão vazias e quais colunas foram reconhecidas como número.
4. Escolha uma coluna de categoria (ex.: produto, depósito, transportadora) e uma de medida (ex.: quantidade, valor) pra ver os gráficos de barras e de linha.
5. Use a busca e a ordenação da tabela pra investigar linhas específicas.
6. Se quiser, exporte a visão filtrada em CSV — a exportação também é gerada no seu navegador.

Sem arquivo em mãos? O projeto já abre com dados de demonstração fictícios pra você testar o fluxo antes de importar o seu.

## Exemplo com dados fictícios

Imagine um CSV inventado de movimentação:

```csv
produto,deposito,quantidade
Caixa de papelão,CD Norte,120
Fita adesiva,CD Norte,45
Caixa de papelão,CD Sul,80
Etiqueta térmica,CD Sul,
```

Ao importar, você veria de cara: 4 linhas, 1 célula vazia (a quantidade da etiqueta) e, agrupando por `deposito` somando `quantidade`, CD Norte com 165 e CD Sul com 80 — sem precisar montar fórmula nenhuma.

## Um caso de logística

Pense em quem confere o estoque no fim do turno: o sistema exporta um CSV de movimentação do dia e a pessoa precisa saber quanto saiu de cada depósito e se algum item ficou sem quantidade lançada. Em vez de subir esse arquivo num serviço online (expondo dados da operação) ou montar tabela dinâmica na pressa, ela abre o Clarity, arrasta o CSV, agrupa por depósito, filtra os itens com campo vazio e exporta só o recorte que precisa mandar pra próxima área. Tudo local, no computador dela.

---

## Sobre o projeto

**CSV analytics, made clear.** Clarity is a privacy-first data exploration workspace that turns a spreadsheet into an interactive dashboard in seconds. Import a CSV, inspect its quality, discover patterns and export the slice you need — all in your browser.

![Clarity dashboard preview](docs/dashboard-preview.svg)

## Features

- **Instant CSV import** with drag-and-drop, quoted-field handling, and automatic comma, semicolon, or tab delimiter detection.
- **Interactive analysis** with configurable category and measure, plus bar and line charts.
- **Data quality profiling** with completeness score, missing-cell count, and numeric-column detection.
- **Search, sort, and paginate** through records with a responsive data table.
- **Export your view** as a CSV, including active search filters.
- **Safer spreadsheet exports** escape formula-leading cell values to help prevent CSV formula injection.
- **Privacy by design:** all parsing, analysis, and export happen locally in your browser; file contents are never stored or transmitted.
- **Accessible UI** with keyboard-friendly controls, clear focus styles, labels, and status announcements.
- **Useful demo data** available immediately, so the dashboard is ready to explore before importing a file.

## Run locally

No build step or dependencies required.

1. Clone the repository.
2. Open `index.html` in a modern browser, or serve the folder locally:

   ```bash
   python -m http.server 8000
   ```

3. Visit [http://localhost:8000](http://localhost:8000).

## Architecture

- `csv.js` contains the pure CSV parser, number normalization, data profiling, aggregation, and safe export utilities.
- `app.js` owns the dashboard state, DOM rendering, interactions, and local file handling.
- `styles.css` and `index.html` provide the responsive, accessible interface without a build pipeline or external runtime dependencies.

## CSV format

Clarity expects a header row and supports UTF-8 CSVs, quoted values, escaped quotes, and comma, semicolon, or tab-separated files. Files up to 15 MB are accepted. For privacy and responsiveness, very large files should be sampled before import.

## Tests

The JavaScript logic is covered by Node.js 18+'s built-in test runner and needs no test dependencies:

```bash
npm test
```

## Technology

- Semantic HTML, modern CSS, and vanilla JavaScript (ES modules)
- SVG data visualizations rendered locally
- Node.js built-in test runner for the pure data utilities

## License

MIT. See [LICENSE](LICENSE).
