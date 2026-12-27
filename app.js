import { parseCsv, parseNumber, profileData, serializeCsv } from "./csv.js";
import { compare, compareDepots, countCoverable, detectRoles, filterRecords, findSurplus, restockReport, stockLevels } from "./stock.js";
import { demoCsv, demoName } from "./demo.js";

const PAGE = 10;
const LEVELS = 8;
const COUNT = "\u0000count";
const VALUE = "\u0000value";
const ROLE_LABELS = { item: "Item", quantity: "Saldo", minimum: "Mínimo", depot: "Depósito", price: "Preço unitário" };

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const option = (value, label = value) => el("option", { value, textContent: label });
const format = (value, digits = 2) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: digits }).format(value);
const money = (value) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
const plural = (count, one, many) => `${format(count)} ${count === 1 ? one : many}`;

let state;
let view;

function load(data, fileName, isDemo = false) {
  const profile = profileData(data.headers, data.records, data.decimal);
  const roles = detectRoles(data.headers, profile.numericColumns);
  state = { ...data, fileName, isDemo, profile, roles, search: "", filters: new Map(), onlyShort: false, page: 0, allLevels: false, sortBy: "", direction: 1 };
  const text = data.headers.filter((header) => !profile.numericColumns.includes(header));
  const distinct = (header) => new Set(data.records.map((record) => record[header])).size;
  // Agrupar por uma coluna que quase não se repete não compara nada.
  const useful = text.filter((header) => distinct(header) <= Math.max(12, data.records.length / 2));
  state.split = roles.depot;
  state.dimension = useful.find((header) => header !== roles.depot && /categ|grupo|tipo|famil/i.test(header)) ?? useful.find((header) => header !== roles.depot) ?? roles.depot ?? data.headers[0];
  state.dimension ||= data.headers[0];
  if (state.split === state.dimension) state.split = "";
  state.measure = roles.quantity && roles.price ? VALUE : roles.quantity || profile.numericColumns[0] || COUNT;
  $("search-input").value = "";
  $("only-short").checked = false;
  renderFile();
  renderSelects();
  render();
}

/* Filtros valem para a tela toda: estoque, comparação, tabela e exportações. */
function computeView() {
  let records = filterRecords(state.records, state.headers, state);
  let levels = stockLevels(records, state.roles, state.decimal);
  if (state.onlyShort) {
    levels = levels.filter((level) => level.missing > 0);
    const short = new Set(levels.map((level) => level.record));
    records = records.filter((record) => short.has(record));
  }
  // A sobra é procurada no arquivo inteiro: o filtro esconde depósitos, não o estoque deles.
  view = { records, levels, short: levels.filter((level) => level.missing > 0), surplusOf: state.surplusOf ??= findSurplus(stockLevels(state.records, state.roles, state.decimal), state.roles) };
}

function render() {
  computeView();
  renderAnswer();
  renderChips();
  renderStock();
  renderChart();
  renderTable();
}

function renderAnswer() {
  const { records, levels, short } = view;
  const hasStock = Boolean(state.roles.quantity && state.roles.minimum);
  $("stock").hidden = $("short-wrap").hidden = !hasStock;
  if (!records.length) {
    $("headline").textContent = "Nenhum registro com esses filtros";
    $("subline").textContent = "Remova um filtro para voltar a ver os dados.";
  } else if (!hasStock) {
    $("headline").textContent = `${plural(records.length, "registro", "registros")} em ${plural(state.headers.length, "coluna", "colunas")}`;
    $("subline").textContent = "Não encontrei colunas de saldo e de mínimo. Se elas existem com outro nome, escolha em Sobre o arquivo.";
  } else if (!short.length) {
    $("headline").textContent = "Nada abaixo do mínimo";
    $("subline").textContent = `${plural(levels.length, "item conferido", "itens conferidos")}.`;
  } else {
    const cost = short.reduce((sum, level) => sum + (level.cost ?? 0), 0);
    const movable = countCoverable(short, state.roles, view.surplusOf);
    $("headline").textContent = state.onlyShort ? `${plural(short.length, "item", "itens")} abaixo do mínimo` : `${format(short.length)} de ${plural(levels.length, "item", "itens")} abaixo do mínimo`;
    $("subline").textContent = [
      state.roles.price && `Repor tudo custa ${money(cost)}.`,
      movable && `${plural(movable, "falta pode ser coberta", "faltas podem ser cobertas")} com sobra de outro depósito.`,
    ].filter(Boolean).join(" ");
  }
}

function renderChips() {
  const chips = [...state.filters].map(([header, filter]) => {
    const text = filter.values
      ? [...filter.values].map((value) => value || "vazio").join(", ")
      : [filter.min !== undefined && `a partir de ${format(filter.min)}`, filter.max !== undefined && `até ${format(filter.max)}`].filter(Boolean).join(" ");
    const button = el("button", { type: "button", title: "Remover filtro" }, `${header}: ${text}`, el("span", { textContent: "×", ariaHidden: "true" }));
    button.setAttribute("aria-label", `Remover filtro ${header}: ${text}`);
    button.onclick = () => { state.filters.delete(header); refilter(); $("add-filter").focus(); };
    return el("li", {}, button);
  });
  if (chips.length > 1) {
    const clear = el("button", { type: "button", className: "quiet", textContent: "Limpar filtros" });
    clear.onclick = () => { state.filters.clear(); refilter(); $("add-filter").focus(); };
    chips.push(el("li", {}, clear));
  }
  $("chips").replaceChildren(...chips);
}
function refilter() { state.page = 0; render(); }

function renderStock() {
  if ($("stock").hidden) return;
  const { item, depot } = state.roles;
  const { levels, short } = view;
  const shown = levels.slice(0, state.allLevels ? 200 : LEVELS);
  $("levels").replaceChildren(...shown.map((level) => {
    const [surplus] = level.missing ? view.surplusOf(level) : [];
    const gauge = el("span", { className: "gauge", ariaHidden: "true" }, el("i"));
    const cell = el("span", { className: "against" }, gauge, surplus ? el("span", { className: "surplus", textContent: `${surplus.depot} tem ${format(surplus.extra)} acima do mínimo` }) : "");
    // A escala vai até 1,5 vez o mínimo, por isso a marca do mínimo cai a dois terços de todas as linhas.
    gauge.firstChild.style.transform = `scaleX(${Math.max(0, Math.min(1, level.coverage / 1.5))})`;
    return el("li", { className: level.missing ? "short" : "" },
      el("span", { className: "item" }, el("strong", { textContent: level.record[item] || "Item sem nome" }), el("small", { textContent: level.record[depot] ?? "" })),
      cell,
      el("span", { className: "figures" },
        el("strong", { textContent: `${format(level.quantity)} de ${format(level.minimum)}` }),
        el("small", { textContent: level.missing ? `faltam ${format(level.missing)}${level.cost === null ? "" : `, ${money(level.cost)}`}` : "acima do mínimo" })));
  }));
  if (!levels.length) $("levels").replaceChildren(el("li", { className: "empty", textContent: "Nenhum item com saldo e mínimo nestes filtros." }));
  $("more-levels").hidden = levels.length <= LEVELS;
  $("more-levels").textContent = state.allLevels ? "Mostrar menos" : `Mostrar ${levels.length > 200 ? "os 200 mais críticos" : `todos os ${format(levels.length)}`}`;
  $("export-restock").disabled = !short.length;

  $("depots-panel").hidden = !depot;
  if (!depot) return;
  // O filtro de depósito não vale aqui: sem os outros não haveria comparação.
  const others = new Map(state.filters);
  others.delete(depot);
  const all = stockLevels(filterRecords(state.records, state.headers, { ...state, filters: others }), state.roles, state.decimal);
  $("depots").replaceChildren(...compareDepots(all, depot).map((row) => {
    const active = state.filters.get(depot)?.values?.has(row.name) ?? false;
    const button = el("button", { type: "button", textContent: row.name || "Sem depósito" });
    button.setAttribute("aria-pressed", String(active));
    button.onclick = () => { if (active) state.filters.delete(depot); else state.filters.set(depot, { values: new Set([row.name]) }); refilter(); [...$("depots").querySelectorAll("button")].find((other) => other.textContent === button.textContent)?.focus({ preventScroll: true }); };
    return el("tr", {}, el("th", { scope: "row" }, button), el("td", { textContent: `${row.short} de ${row.items}` }), el("td", { textContent: state.roles.price ? money(row.cost) : format(row.missing) }));
  }));
}

function measureOf(key) {
  const number = (record, header) => parseNumber(record[header], state.decimal);
  if (key === COUNT) return () => 1;
  if (key !== VALUE) return (record) => number(record, key);
  return (record) => {
    const [quantity, price] = [number(record, state.roles.quantity), number(record, state.roles.price)];
    return quantity === null || price === null ? null : quantity * price;
  };
}
function renderSelects() {
  const { headers, profile, roles } = state;
  $("measure-select").replaceChildren(...(roles.quantity && roles.price ? [option(VALUE, "valor em estoque")] : []), ...profile.numericColumns.map((header) => option(header)), option(COUNT, "número de registros"));
  $("dimension-select").replaceChildren(...headers.map((header) => option(header)));
  $("split-select").replaceChildren(option("", "nada"), ...headers.filter((header) => !profile.numericColumns.includes(header)).map((header) => option(header)));
  $("filter-column").replaceChildren(...headers.map((header) => option(header)));
  $("measure-select").value = state.measure;
  $("dimension-select").value = state.dimension;
  $("split-select").value = state.split;
}
function renderChart() {
  const split = state.split === state.dimension ? "" : state.split;
  const { series, rows, hidden } = compare(view.records, state.dimension, split, measureOf(state.measure));
  const show = state.measure === VALUE || state.measure === state.roles.price ? money : format;
  const largest = Math.max(...rows.flatMap((row) => row.values.map(Math.abs)), 0) || 1;
  $("legend").replaceChildren(...(split ? series.map((name, i) => el("li", { className: `s${i}` }, el("i"), name)) : []));
  $("chart").replaceChildren(...rows.map((row) => el("li", {},
    el("strong", { textContent: row.label }),
    el("div", {}, ...row.values.map((value, i) => {
      const bar = el("i", { className: value < 0 ? "negative" : "" });
      bar.style.transform = `scaleX(${Math.abs(value) / largest})`;
      return el("p", { className: `s${i}` }, el("span", { className: "track", ariaHidden: "true" }, bar), el("span", {}, split ? el("span", { className: "sr-only", textContent: `${series[i]}: ` }) : "", show(value)));
    })))));
  if (!rows.length) $("chart").replaceChildren(el("li", { className: "empty", textContent: "Não há números para esta combinação." }));
  $("chart-note").textContent = hidden ? `Mostrando as 10 maiores categorias. Outras ${format(hidden)} ficaram de fora.` : "";
}

function sortedRecords() {
  const { sortBy, direction, decimal } = state;
  if (!sortBy) return view.records;
  return [...view.records].sort((left, right) => {
    const [a, b] = [left[sortBy] ?? "", right[sortBy] ?? ""];
    if (!a || !b) return a ? -1 : b ? 1 : 0;
    const [x, y] = [parseNumber(a, decimal), parseNumber(b, decimal)];
    return (x !== null && y !== null ? x - y : a.localeCompare(b, "pt-BR", { numeric: true, sensitivity: "base" })) * direction;
  });
}
function renderTable() {
  const { headers, profile, sortBy, direction } = state;
  const numeric = new Set(profile.numericColumns);
  const short = new Set(view.short.map((level) => level.record));
  $("table-header").replaceChildren(...headers.map((header) => {
    const active = sortBy === header;
    const button = el("button", { type: "button" }, header, el("span", { ariaHidden: "true", textContent: active ? (direction === 1 ? "↑" : "↓") : "" }));
    button.onclick = () => { state.direction = active ? -direction : 1; state.sortBy = header; state.page = 0; renderTable(); $("table-header").children[headers.indexOf(header)].firstChild.focus(); };
    const cell = el("th", { scope: "col", className: numeric.has(header) ? "number" : "" }, button);
    if (active) cell.setAttribute("aria-sort", direction === 1 ? "ascending" : "descending");
    return cell;
  }));
  const rows = sortedRecords();
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  state.page = Math.min(state.page, pages - 1);
  const start = state.page * PAGE;
  $("table-body").replaceChildren(...rows.slice(start, start + PAGE).map((record) => el("tr", {}, ...headers.map((header) => {
    const value = record[header] ?? "";
    const names = [numeric.has(header) && "number", !value && "blank", header === state.roles.quantity && short.has(record) && "low"];
    return el("td", { className: names.filter(Boolean).join(" "), textContent: value || "vazio" });
  }))));
  $("table-count").textContent = rows.length ? `${format(start + 1)} a ${format(Math.min(start + PAGE, rows.length))} de ${plural(rows.length, "registro", "registros")}` : "Nenhum registro";
  $("prev-page").disabled = state.page === 0;
  $("next-page").disabled = state.page >= pages - 1;
  $("export-button").disabled = !rows.length;
}

function renderFile() {
  const { headers, records, profile, roles } = state;
  $("file-name").textContent = state.fileName;
  $("file-meta").textContent = state.isDemo ? "dados fictícios de demonstração" : plural(records.length, "registro", "registros");
  const missing = headers.map((header) => [header, records.filter((record) => !record[header]).length]).filter(([, count]) => count);
  $("quality-text").textContent = missing.length
    ? `${plural(profile.missing, "célula vazia", "células vazias")} em ${format(profile.totalCells)}. Toque em uma coluna para ver as linhas.`
    : `As ${format(profile.totalCells)} células estão preenchidas.`;
  $("missing").replaceChildren(...missing.map(([header, count]) => {
    const button = el("button", { type: "button", textContent: `${header}: ${plural(count, "vazia", "vazias")}` });
    button.onclick = () => { state.filters.set(header, { values: new Set([""]) }); refilter(); $("records-title").scrollIntoView({ block: "start" }); };
    return el("li", {}, button);
  }));
  $("roles").replaceChildren(...Object.entries(ROLE_LABELS).map(([role, label]) => {
    const select = el("select", {}, option("", "não usar"), ...headers.map((header) => option(header)));
    select.value = roles[role];
    select.onchange = () => { roles[role] = select.value; state.surplusOf = undefined; if (state.measure === VALUE && !(roles.quantity && roles.price)) state.measure = roles.quantity || COUNT; renderSelects(); render(); };
    return el("label", {}, label, select);
  }));
}

function renderFilterMenu() {
  const header = $("filter-column").value;
  const current = state.filters.get(header);
  const set = (filter) => { if (filter) state.filters.set(header, filter); else state.filters.delete(header); refilter(); };
  if (state.profile.numericColumns.includes(header)) {
    const inputs = ["min", "max"].map((key) => {
      const input = el("input", { type: "number", step: "any", value: current?.[key] ?? "" });
      input.oninput = () => {
        const [min, max] = inputs.map((field) => (Number.isFinite(field.valueAsNumber) ? field.valueAsNumber : undefined));
        set(min === undefined && max === undefined ? null : { min, max });
      };
      return input;
    });
    $("filter-body").replaceChildren(el("div", { className: "range" }, el("label", {}, "A partir de", inputs[0]), el("label", {}, "Até", inputs[1])));
    return;
  }
  const counts = new Map();
  for (const record of state.records) counts.set(record[header], (counts.get(record[header]) ?? 0) + 1);
  const values = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR"));
  const list = values.slice(0, 100).map(([value, count]) => {
    const input = el("input", { type: "checkbox", checked: current?.values?.has(value) ?? false });
    input.onchange = () => {
      const chosen = new Set(state.filters.get(header)?.values ?? []);
      if (input.checked) chosen.add(value); else chosen.delete(value);
      set(chosen.size ? { values: chosen } : null);
    };
    return el("label", { className: "check" }, input, el("span", { textContent: value || "vazio" }), el("small", { textContent: format(count) }));
  });
  if (values.length > 100) list.push(el("p", { className: "note", textContent: "Mostrando os 100 valores mais frequentes. Use a busca para os outros." }));
  $("filter-body").replaceChildren(...list);
}

function toast(message) {
  const node = el("p", { textContent: message });
  $("toasts").append(node);
  setTimeout(() => node.remove(), 5000);
}
function download(headers, records, suffix, done) {
  const url = URL.createObjectURL(new Blob(["\uFEFF", serializeCsv(headers, records, state.delimiter)], { type: "text/csv;charset=utf-8" }));
  el("a", { href: url, download: `${state.fileName.replace(/\.csv$/i, "")}-${suffix}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(done);
}

async function openFile(file) {
  if (!file) return;
  if (!/\.csv$/i.test(file.name)) return toast("Escolha um arquivo com extensão .csv.");
  if (file.size > 15 * 1024 * 1024) return toast("O arquivo passa de 15 MB. Divida em partes menores.");
  try {
    const data = parseCsv(await readText(file));
    if (data.headers.length > 200) throw new Error("O arquivo passa de 200 colunas.");
    if (data.records.length > 100_000) throw new Error("O arquivo passa de 100.000 registros.");
    load(data, file.name);
    toast(`${plural(data.records.length, "registro lido", "registros lidos")} de ${file.name}.`);
  } catch (error) {
    toast(error instanceof Error ? error.message : "Não consegui ler este arquivo.");
  }
}
/** Planilhas brasileiras antigas saem em Windows-1252, não em UTF-8. */
async function readText(file) {
  const bytes = await file.arrayBuffer();
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new TextDecoder("windows-1252").decode(bytes); }
}

$("import-button").onclick = () => $("file-input").click();
$("file-input").onchange = (event) => { openFile(event.target.files[0]); event.target.value = ""; };
// Em arquivos grandes, filtrar a cada tecla travaria a digitação.
let typing;
$("search-input").oninput = (event) => {
  clearTimeout(typing);
  typing = setTimeout(() => { state.search = event.target.value; refilter(); }, state.records.length > 5000 ? 250 : 0);
};
$("only-short").onchange = (event) => { state.onlyShort = event.target.checked; refilter(); };
$("filter-column").onchange = renderFilterMenu;
$("filter-menu").addEventListener("beforetoggle", (event) => {
  if (event.newState !== "open") return;
  renderFilterMenu();
  const box = $("add-filter").getBoundingClientRect();
  $("filter-menu").style.top = `${box.bottom + 4}px`;
  $("filter-menu").style.left = `${Math.max(16, Math.min(box.left, innerWidth - 336))}px`;
});
addEventListener("scroll", () => $("filter-menu").hidePopover(), { passive: true });
$("more-levels").onclick = () => { state.allLevels = !state.allLevels; renderStock(); };
$("export-restock").onclick = () => {
  const report = restockReport(view.levels, state.roles, view.surplusOf, state.decimal);
  download(report.headers, report.records, "reposicao", `${plural(report.records.length, "item", "itens")} no relatório de reposição.`);
};
$("export-button").onclick = () => download(state.headers, sortedRecords(), "filtrado", `${plural(view.records.length, "registro exportado", "registros exportados")}.`);
for (const key of ["measure", "dimension", "split"]) $(`${key}-select`).onchange = (event) => { state[key] = event.target.value; renderChart(); };
$("prev-page").onclick = () => { state.page -= 1; renderTable(); };
$("next-page").onclick = () => { state.page += 1; renderTable(); };

if (/Mac|iPhone|iPad/.test(navigator.platform)) $("shortcut").textContent = "⌘ K";
addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); $("search-input").focus(); }
});
const hasFiles = (event) => event.dataTransfer?.types.includes("Files");
addEventListener("dragenter", (event) => { if (hasFiles(event)) { event.preventDefault(); $("drop").hidden = false; } });
addEventListener("dragover", (event) => { if (hasFiles(event)) event.preventDefault(); });
addEventListener("dragleave", (event) => { if (!event.relatedTarget) $("drop").hidden = true; });
addEventListener("drop", (event) => { if (hasFiles(event)) { event.preventDefault(); $("drop").hidden = true; openFile(event.dataTransfer.files[0]); } });

const root = document.documentElement;
try { root.dataset.theme = localStorage.getItem("clarity-theme") ?? ""; } catch { /* sem armazenamento: segue o sistema */ }
$("theme").onclick = () => {
  const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  root.dataset.theme = dark ? "light" : "dark";
  try { localStorage.setItem("clarity-theme", root.dataset.theme); } catch { /* vale só nesta visita */ }
};

load(parseCsv(demoCsv), demoName, true);
