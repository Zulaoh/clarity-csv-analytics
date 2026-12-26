# Clarity

**CSV analytics, made clear.** Clarity is a privacy-first data exploration workspace that turns a spreadsheet into an interactive dashboard in seconds. Import a CSV, inspect its quality, discover patterns and export the slice you need — all in your browser.

![Clarity dashboard preview](docs/dashboard-preview.svg)

## Why Clarity

Analysts and product teams routinely receive CSVs before they have access to a full BI stack. Clarity helps answer the first questions immediately: What is in this file? Is it complete? Which groups stand out? It is useful from the first click, and it never uploads your data.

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
