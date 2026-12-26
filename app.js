import { aggregateBy, parseCsv, parseNumber, profileData, serializeCsv } from "./csv.js";

const demoRows = [
  ["2025-01-03", "Cliente 01", "Sudeste", "Eletrônicos", "R$ 1.890,00", 3, "Concluído", "Orgânico"],
  ["2025-01-04", "Cliente 02", "Sul", "Casa", "R$ 640,00", 2, "Concluído", "Busca"],
  ["2025-01-06", "Cliente 03", "Nordeste", "Moda", "R$ 328,00", 4, "Pendente", "Social"],
  ["2025-01-08", "Cliente 04", "Sudeste", "Casa", "R$ 1.240,00", 1, "Concluído", "Orgânico"],
  ["2025-01-10", "Cliente 05", "Centro-Oeste", "Eletrônicos", "R$ 2.480,00", 2, "Concluído", "Indicação"],
  ["2025-01-12", "Cliente 06", "Sul", "Moda", "R$ 519,00", 3, "Pendente", "Busca"],
  ["2025-01-14", "Cliente 07", "Nordeste", "Casa", "R$ 875,00", 2, "Concluído", "Social"],
  ["2025-01-17", "Cliente 08", "Sudeste", "Eletrônicos", "R$ 3.190,00", 1, "Concluído", "Busca"],
  ["2025-01-19", "Cliente 09", "Sul", "Casa", "R$ 720,00", 2, "Concluído", "Indicação"],
  ["2025-01-21", "Cliente 10", "Nordeste", "Moda", "R$ 458,00", 3, "Cancelado", "Orgânico"],
  ["2025-01-23", "Cliente 11", "Centro-Oeste", "Casa", "R$ 1.360,00", 2, "Concluído", "Social"],
  ["2025-01-25", "Cliente 12", "Sudeste", "Moda", "R$ 740,00", 5, "Concluído", "Busca"],
  ["2025-01-27", "Cliente 02", "Sul", "Eletrônicos", "R$ 2.150,00", 1, "Pendente", "Orgânico"],
  ["2025-01-29", "Cliente 13", "Nordeste", "Casa", "R$ 960,00", 2, "Concluído", "Indicação"],
  ["2025-02-02", "Cliente 14", "Sudeste", "Eletrônicos", "R$ 2.890,00", 2, "Concluído", "Social"],
  ["2025-02-04", "Cliente 15", "Centro-Oeste", "Moda", "R$ 610,00", 4, "Concluído", "Busca"],
  ["2025-02-06", "Cliente 07", "Sul", "Casa", "R$ 1.080,00", 3, "Pendente", "Orgânico"],
  ["2025-02-08", "Cliente 09", "Nordeste", "Eletrônicos", "R$ 1.790,00", 1, "Concluído", "Social"],
  ["2025-02-10", "Cliente 01", "Sudeste", "Casa", "R$ 920,00", 2, "Concluído", "Busca"],
  ["2025-02-13", "Cliente 12", "Sul", "Moda", "R$ 388,00", 2, "Cancelado", "Indicação"],
  ["2025-02-16", "Cliente 13", "Centro-Oeste", "Casa", "R$ 1.280,00", 3, "Concluído", "Orgânico"],
  ["2025-02-19", "Cliente 08", "Sudeste", "Eletrônicos", "R$ 3.490,00", 2, "Concluído", "Busca"],
  ["2025-02-22", "Cliente 03", "Nordeste", "Moda", "", 2, "Pendente", "Social"],
  ["2025-02-25", "Cliente 11", "Sul", "Casa", "R$ 845,00", 1, "", "Indicação"],
];
const demoHeaders = ["Data", "Cliente", "Região", "Categoria", "Receita", "Itens", "Status", "Canal"];

const state = {
  headers: demoHeaders,
  records: demoRows.map((values) => Object.fromEntries(demoHeaders.map((header, index) => [header, String(values[index] ?? "")]))),
  fileName: "vendas_q1.csv",
  isDemo: true,
  page: 0,
  pageSize: 8,
  search: "",
  sortBy: "",
  sortDirection: 1,
  dimension: "Região",
  measure: "Receita",
  chartType: "bar",
};

const byId = (id) => document.getElementById(id);
const svgNamespace = "http://www.w3.org/2000/svg";
const formatInteger = (value) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(value);
const formatDecimal = (value, maximumFractionDigits = 1) =>
  new Intl.NumberFormat("pt-BR", { maximumFractionDigits }).format(value);
const titleCase = (value) => value.slice(0, 1).toLocaleUpperCase("pt-BR") + value.slice(1);

function showToast(message, isError = false) {
  const toast = document.createElement("div");
  toast.className = `toast${isError ? " toast-error" : ""}`;
  toast.setAttribute("role", isError ? "alert" : "status");
  toast.textContent = message;
  byId("toast-region").append(toast);
  window.setTimeout(() => toast.remove(), 4200);
}

function currentRows() {
  let rows = state.records;
  if (state.search) {
    const query = state.search.toLocaleLowerCase("pt-BR");
    rows = rows.filter((record) => state.headers.some((header) => String(record[header] ?? "").toLocaleLowerCase("pt-BR").includes(query)));
  }
  if (state.sortBy) {
    const header = state.sortBy;
    const direction = state.sortDirection;
    rows = [...rows].sort((left, right) => {
      const leftRaw = String(left[header] ?? "").trim();
      const rightRaw = String(right[header] ?? "").trim();
      if (!leftRaw) return rightRaw ? 1 : 0;
      if (!rightRaw) return -1;
      const leftNumber = parseNumber(leftRaw);
      const rightNumber = parseNumber(rightRaw);
      if (leftNumber !== null && rightNumber !== null) return (leftNumber - rightNumber) * direction;
      return leftRaw.localeCompare(rightRaw, "pt-BR", { numeric: true, sensitivity: "base" }) * direction;
    });
  }
  return rows;
}

function renderMetricCards() {
  const profile = profileData(state.headers, state.records);
  byId("metric-rows").textContent = formatInteger(state.records.length);
  byId("metric-columns").textContent = formatInteger(state.headers.length);
  byId("rows-foot").textContent = state.search ? `${formatInteger(currentRows().length)} correspondem à busca` : "Linhas no conjunto";
  byId("columns-foot").textContent = profile.numericColumns.length ? `${profile.numericColumns.length} campos numéricos` : "Campos detectados";
  byId("metric-integrity").replaceChildren(
    document.createTextNode(formatDecimal(profile.integrity)),
    Object.assign(document.createElement("span"), { className: "value-unit", textContent: "%" }),
  );
  const revenueHeader = state.headers.find((header) => /receita|revenue|venda|sales|amount|valor|total/i.test(header));
  const totalHeader = revenueHeader || profile.numericColumns[0];
  byId("average-label").textContent = revenueHeader ? "Receita total" : totalHeader ? "Soma total" : "Campos numéricos";
  if (totalHeader) {
    const total = state.records.reduce((sum, record) => sum + (parseNumber(record[totalHeader]) || 0), 0);
    byId("metric-total").textContent = revenueHeader
      ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(total)
      : formatDecimal(total, 2);
    byId("total-foot").textContent = `Soma de ${totalHeader.toLocaleLowerCase("pt-BR")}`;
  } else {
    byId("metric-total").textContent = "—";
    byId("total-foot").textContent = "Nenhuma coluna numérica";
  }
  byId("quality-score").textContent = formatInteger(Math.round(profile.integrity));
  byId("quality-status").textContent = profile.integrity >= 95 ? "Muito bom" : profile.integrity >= 80 ? "Atenção leve" : "Precisa revisar";
  byId("quality-progress").style.width = `${profile.integrity}%`;
  byId("quality-progress").parentElement.setAttribute("aria-valuenow", String(Math.round(profile.integrity)));
  byId("filled-count").textContent = formatInteger(profile.filled);
  byId("missing-count").textContent = formatInteger(profile.missing);
  byId("numeric-count").textContent = formatInteger(profile.numericColumns.length);
  byId("missing-foot").textContent = profile.missing
    ? `${formatInteger(profile.missing)} ${profile.missing === 1 ? "valor ausente" : "valores ausentes"}`
    : "Nenhum valor ausente";
  const note = byId("quality-note");
  note.replaceChildren();
  if (profile.missing) {
    const missingRatio = formatDecimal((profile.missing / Math.max(profile.totalCells, 1)) * 100);
    note.append("Seu conjunto está pronto para análise. ", document.createElement("strong"));
    note.lastChild.textContent = `${missingRatio}%`;
    note.append(" dos campos estão vazios.");
  } else {
    note.textContent = "Todos os campos estão preenchidos. Seu conjunto está pronto para análise.";
  }
}

function renderSelects() {
  const profile = profileData(state.headers, state.records);
  const dimensionOptions = state.headers.filter((header) => !profile.numericColumns.includes(header));
  const measureOptions = profile.numericColumns;
  const dimensionSelect = byId("dimension-select");
  const measureSelect = byId("measure-select");
  const previousDimension = state.dimension;
  const previousMeasure = state.measure;
  dimensionSelect.replaceChildren();
  measureSelect.replaceChildren();
  for (const header of dimensionOptions) {
    const option = document.createElement("option");
    option.value = header;
    option.textContent = header;
    dimensionSelect.append(option);
  }
  for (const header of measureOptions) {
    const option = document.createElement("option");
    option.value = header;
    option.textContent = header;
    measureSelect.append(option);
  }
  state.dimension = dimensionOptions.includes(previousDimension) ? previousDimension : dimensionOptions[0] || state.headers[0] || "";
  state.measure = measureOptions.includes(previousMeasure) ? previousMeasure : measureOptions[0] || "";
  dimensionSelect.value = state.dimension;
  measureSelect.value = state.measure;
  measureSelect.disabled = measureOptions.length === 0;
  byId("chart-description").textContent = state.measure
    ? `${state.measure} por ${state.dimension}`
    : `Registros por ${state.dimension}`;
  byId("legend-name").textContent = state.measure || "Registros";
}

function renderChart() {
  const container = byId("chart-container");
  container.replaceChildren();
  if (!state.measure || !state.dimension) {
    container.className = "chart-container chart-empty";
    container.textContent = "Importe uma coluna numérica para visualizar uma métrica.";
    return;
  }
  container.className = "chart-container";
  const values = aggregateBy(state.records, state.dimension, state.measure);
  if (!values.length) {
    container.className = "chart-container chart-empty";
    container.textContent = "Não há valores numéricos para esta combinação.";
    return;
  }

  const width = 680;
  const height = 190;
  const margin = { top: 18, right: 14, bottom: 35, left: 42 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const maximum = Math.max(...values.map((item) => item.value), 1);
  const svg = document.createElementNS(svgNamespace, "svg");
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  svg.setAttribute("aria-hidden", "true");
  const defs = document.createElementNS(svgNamespace, "defs");
  const gradient = document.createElementNS(svgNamespace, "linearGradient");
  gradient.setAttribute("id", "chart-gradient");
  gradient.setAttribute("x1", "0");
  gradient.setAttribute("x2", "0");
  gradient.setAttribute("y1", "0");
  gradient.setAttribute("y2", "1");
  for (const [offset, color, opacity] of [["0%", "#8179e9", ".24"], ["100%", "#8179e9", ".01"]]) {
    const stop = document.createElementNS(svgNamespace, "stop");
    stop.setAttribute("offset", offset);
    stop.setAttribute("stop-color", color);
    stop.setAttribute("stop-opacity", opacity);
    gradient.append(stop);
  }
  defs.append(gradient);
  svg.append(defs);

  for (let tick = 0; tick <= 4; tick += 1) {
    const ratio = tick / 4;
    const y = margin.top + plotHeight * ratio;
    const grid = document.createElementNS(svgNamespace, "line");
    grid.setAttribute("x1", String(margin.left));
    grid.setAttribute("x2", String(width - margin.right));
    grid.setAttribute("y1", String(y));
    grid.setAttribute("y2", String(y));
    grid.setAttribute("class", "chart-gridline");
    svg.append(grid);
    const label = document.createElementNS(svgNamespace, "text");
    label.setAttribute("x", String(margin.left - 8));
    label.setAttribute("y", String(y + 3));
    label.setAttribute("text-anchor", "end");
    label.setAttribute("class", "chart-axis-label");
    label.textContent = formatCompact(maximum * (1 - ratio));
    svg.append(label);
  }

  const slot = plotWidth / values.length;
  const points = values.map((item, index) => ({
    ...item,
    x: margin.left + slot * (index + 0.5),
    y: margin.top + plotHeight * (1 - item.value / maximum),
  }));
  if (state.chartType === "line" && points.length > 1) {
    const area = document.createElementNS(svgNamespace, "path");
    area.setAttribute("class", "chart-area");
    area.setAttribute(
      "d",
      `M ${points[0].x} ${margin.top + plotHeight} L ${points.map((point) => `${point.x} ${point.y}`).join(" L ")} L ${points[points.length - 1].x} ${margin.top + plotHeight} Z`,
    );
    svg.append(area);
    const line = document.createElementNS(svgNamespace, "polyline");
    line.setAttribute("class", "chart-line");
    line.setAttribute("points", points.map((point) => `${point.x},${point.y}`).join(" "));
    svg.append(line);
  }
  for (const [index, point] of points.entries()) {
    if (state.chartType === "bar") {
      const barWidth = Math.min(40, slot * 0.52);
      const bar = document.createElementNS(svgNamespace, "rect");
      bar.setAttribute("x", String(point.x - barWidth / 2));
      bar.setAttribute("y", String(point.y));
      bar.setAttribute("width", String(barWidth));
      bar.setAttribute("height", String(Math.max(0, margin.top + plotHeight - point.y)));
      bar.setAttribute("rx", "3");
      bar.setAttribute("class", "chart-bar");
      const title = document.createElementNS(svgNamespace, "title");
      title.textContent = `${point.label}: ${formatDecimal(point.value, 2)}`;
      bar.append(title);
      svg.append(bar);
    } else {
      const circle = document.createElementNS(svgNamespace, "circle");
      circle.setAttribute("cx", String(point.x));
      circle.setAttribute("cy", String(point.y));
      circle.setAttribute("r", "4");
      circle.setAttribute("class", "chart-point");
      const title = document.createElementNS(svgNamespace, "title");
      title.textContent = `${point.label}: ${formatDecimal(point.value, 2)}`;
      circle.append(title);
      svg.append(circle);
    }
    const category = document.createElementNS(svgNamespace, "text");
    category.setAttribute("x", String(point.x));
    category.setAttribute("y", String(height - 12));
    category.setAttribute("text-anchor", "middle");
    category.setAttribute("class", "chart-axis-label");
    category.textContent = point.label.length > 12 ? `${point.label.slice(0, 11)}…` : point.label;
    svg.append(category);
  }
  container.append(svg);
  container.setAttribute("aria-label", `${state.measure} agregado por ${state.dimension}: ${values.map((item) => `${item.label}, ${formatDecimal(item.value, 2)}`).join("; ")}`);
  byId("chart-caption").textContent = `${values.length} ${values.length === 1 ? "categoria exibida" : "categorias exibidas"} · até 10 categorias`;
}

function formatCompact(value) {
  if (Math.abs(value) >= 1000000) return `${formatDecimal(value / 1000000)} mi`;
  if (Math.abs(value) >= 1000) return `${formatDecimal(value / 1000)} mil`;
  return formatDecimal(value, 0);
}

function renderTable() {
  const headers = byId("table-header");
  const body = byId("table-body");
  headers.replaceChildren();
  body.replaceChildren();
  for (const [index, header] of state.headers.entries()) {
    const cell = document.createElement("th");
    cell.scope = "col";
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.sort = header;
    button.setAttribute("aria-label", `Ordenar por ${header}${state.sortBy === header ? state.sortDirection === 1 ? ", crescente" : ", decrescente" : ""}`);
    button.append(document.createTextNode(header));
    const mark = document.createElement("span");
    mark.className = "sort-mark";
    mark.textContent = state.sortBy === header ? (state.sortDirection === 1 ? "↑" : "↓") : "↕";
    mark.setAttribute("aria-hidden", "true");
    button.append(mark);
    cell.append(button);
    if (index === 0) cell.classList.add("table-id");
    headers.append(cell);
  }
  const rows = currentRows();
  const pageCount = Math.max(1, Math.ceil(rows.length / state.pageSize));
  state.page = Math.min(state.page, pageCount - 1);
  const start = state.page * state.pageSize;
  for (const record of rows.slice(start, start + state.pageSize)) {
    const tableRow = document.createElement("tr");
    for (const [index, header] of state.headers.entries()) {
      const cell = document.createElement("td");
      const value = String(record[header] ?? "");
      const statusColumn = /status|situa/i.test(header);
      if (statusColumn && value) {
        const pill = document.createElement("span");
        const status = value.toLocaleLowerCase("pt-BR");
        pill.className = `status-pill${/pendente|pending/.test(status) ? " status-pending" : /cancel|erro|failed/.test(status) ? " status-cancelled" : ""}`;
        pill.textContent = value;
        cell.append(pill);
      } else {
        cell.textContent = value || "—";
        if (index === 0) cell.classList.add("table-id");
        if (parseNumber(value) !== null) cell.classList.add("table-number");
      }
      tableRow.append(cell);
    }
    body.append(tableRow);
  }
  if (!rows.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.className = "table-empty";
    cell.colSpan = Math.max(1, state.headers.length);
    cell.textContent = "Nenhum registro corresponde à busca.";
    row.append(cell);
    body.append(row);
  }
  const visibleStart = rows.length ? start + 1 : 0;
  const visibleEnd = Math.min(start + state.pageSize, rows.length);
  byId("table-count").textContent = state.search
    ? `Mostrando ${formatInteger(visibleStart)}–${formatInteger(visibleEnd)} de ${formatInteger(rows.length)} resultados`
    : `Mostrando ${formatInteger(visibleStart)}–${formatInteger(visibleEnd)} de ${formatInteger(state.records.length)} registros`;
  byId("page-number").textContent = String(state.page + 1);
  byId("prev-page").disabled = state.page === 0;
  byId("next-page").disabled = state.page >= pageCount - 1;
  renderMetricCards();
}

function renderAll() {
  byId("dataset-name").textContent = state.fileName;
  byId("dataset-meta").textContent = state.isDemo ? "Dados de demonstração · Atualizado agora" : `${formatInteger(state.records.length)} registros · Processado neste dispositivo`;
  renderSelects();
  renderChart();
  renderTable();
}

function importDataset(headers, records, fileName) {
  if (!headers.length || !records.length) throw new Error("O arquivo não contém colunas e registros para analisar.");
  if (headers.length > 200) throw new Error("O arquivo excede o limite de 200 colunas.");
  if (records.length > 100000) throw new Error("O arquivo excede o limite de 100.000 registros.");
  state.headers = headers;
  state.records = records;
  state.fileName = fileName;
  state.isDemo = false;
  state.page = 0;
  state.search = "";
  state.sortBy = "";
  byId("search-input").value = "";
  renderAll();
  showToast(`${formatInteger(records.length)} registros importados com sucesso.`);
}

async function handleFile(file) {
  if (!file) return;
  if (!file.name.toLocaleLowerCase("pt-BR").endsWith(".csv")) {
    showToast("Selecione um arquivo com extensão .csv.", true);
    return;
  }
  if (file.size > 15 * 1024 * 1024) {
    showToast("O arquivo excede o limite de 15 MB. Tente importar uma amostra menor.", true);
    return;
  }
  try {
    const parsed = parseCsv(await file.text());
    importDataset(parsed.headers, parsed.records, file.name);
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Não foi possível ler este arquivo CSV.", true);
  }
}

function downloadCsv() {
  const rows = currentRows();
  if (!rows.length) {
    showToast("Não há registros para exportar com este filtro.", true);
    return;
  }
  const blob = new Blob(["\uFEFF", serializeCsv(state.headers, rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${state.fileName.replace(/\.csv$/i, "")}_export.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(`${formatInteger(rows.length)} registros exportados.`);
}

function openFilePicker() {
  byId("file-input").click();
}

function initialize() {
  renderAll();
  byId("import-button").addEventListener("click", openFilePicker);
  byId("nav-import").addEventListener("click", openFilePicker);
  byId("change-dataset").addEventListener("click", openFilePicker);
  byId("file-input").addEventListener("change", (event) => {
    handleFile(event.currentTarget.files?.[0]);
    event.currentTarget.value = "";
  });
  byId("export-button").addEventListener("click", downloadCsv);
  byId("search-input").addEventListener("input", (event) => {
    state.search = event.currentTarget.value.trim();
    state.page = 0;
    renderTable();
  });
  byId("dimension-select").addEventListener("change", (event) => {
    state.dimension = event.currentTarget.value;
    renderChart();
  });
  byId("measure-select").addEventListener("change", (event) => {
    state.measure = event.currentTarget.value;
    renderSelects();
    renderChart();
  });
  document.querySelectorAll("[data-chart]").forEach((button) => {
    button.addEventListener("click", () => {
      state.chartType = button.dataset.chart;
      document.querySelectorAll("[data-chart]").forEach((segment) => {
        const selected = segment === button;
        segment.classList.toggle("active", selected);
        segment.setAttribute("aria-pressed", String(selected));
      });
      renderChart();
    });
  });
  byId("prev-page").addEventListener("click", () => {
    if (state.page > 0) {
      state.page -= 1;
      renderTable();
    }
  });
  byId("next-page").addEventListener("click", () => {
    if ((state.page + 1) * state.pageSize < currentRows().length) {
      state.page += 1;
      renderTable();
    }
  });
  byId("table-header").addEventListener("click", (event) => {
    const button = event.target.closest("[data-sort]");
    if (!button) return;
    const header = button.dataset.sort;
    state.sortDirection = state.sortBy === header ? -state.sortDirection : 1;
    state.sortBy = header;
    state.page = 0;
    renderTable();
  });
  byId("about-button").addEventListener("click", () => byId("about-dialog").showModal());
  document.querySelector(".search-box kbd").textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : "Ctrl K";
  document.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      byId("search-input").focus();
    }
  });
  let overlay;
  window.addEventListener("dragenter", (event) => {
    if (event.dataTransfer?.types.includes("Files")) {
      event.preventDefault();
      if (!overlay) {
        overlay = document.createElement("div");
        overlay.className = "drop-overlay";
        overlay.innerHTML = '<div><svg viewBox="0 0 24 24"><path d="M12 15V3m0 0L7.5 7.5M12 3l4.5 4.5M4 14.5v4A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5v-4"/></svg><strong>Solte seu CSV aqui</strong><span>Seu arquivo será processado somente neste dispositivo</span></div>';
        document.body.append(overlay);
      }
    }
  });
  window.addEventListener("dragover", (event) => {
    if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
  });
  window.addEventListener("dragleave", (event) => {
    if (event.relatedTarget === null) overlay?.remove();
    if (event.relatedTarget === null) overlay = null;
  });
  window.addEventListener("drop", (event) => {
    if (event.dataTransfer?.types.includes("Files")) {
      event.preventDefault();
      const [file] = event.dataTransfer.files;
      overlay?.remove();
      overlay = null;
      handleFile(file);
    }
  });
}

if (typeof document !== "undefined") initialize();
