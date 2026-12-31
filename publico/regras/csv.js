export function detectDelimiter(text) {
  const candidates = [",", ";", "\t"];
  const firstLine = String(text).replace(/^\uFEFF/, "").split(/\r?\n/, 1)[0];
  const counts = candidates.map((delimiter) => {
    let count = 0;
    let quoted = false;
    for (let index = 0; index < firstLine.length; index += 1) {
      if (firstLine[index] === '"') {
        if (quoted && firstLine[index + 1] === '"') index += 1;
        else quoted = !quoted;
      } else if (!quoted && firstLine[index] === delimiter) {
        count += 1;
      }
    }
    return count;
  });
  return candidates[counts.indexOf(Math.max(...counts))] || ",";
}

export function parseCsv(text, delimiter = detectDelimiter(text)) {
  const input = String(text).replace(/^\uFEFF/, "");
  const rows = [];
  // Linha do arquivo em que cada registro começa, para apontar erros onde a pessoa os encontra.
  const lines = [];
  let line = 1;
  let rowLine = 1;
  let row = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (character === "\n" || (character === "\r" && input[index + 1] !== "\n")) line += 1;
    if (quoted) {
      if (character === '"' && input[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"' && field.length === 0) {
      quoted = true;
    } else if (character === delimiter) {
      row.push(field);
      field = "";
    } else if (character === "\n" || character === "\r") {
      row.push(field);
      if (row.some((value) => value.trim() !== "")) { rows.push(row); lines.push(rowLine); }
      row = [];
      field = "";
      if (character === "\r" && input[index + 1] === "\n") { index += 1; line += 1; }
      rowLine = line;
    } else {
      field += character;
    }
  }

  if (quoted) throw new Error("O arquivo termina com um campo entre aspas sem fechamento.");
  row.push(field);
  if (row.some((value) => value.trim() !== "")) { rows.push(row); lines.push(rowLine); }

  if (rows.length < 2) throw new Error("O CSV precisa de uma linha de cabeçalho e ao menos um registro.");
  const columnCount = Math.max(...rows.map((values) => values.length));
  const headers = [];
  const usedHeaders = new Map();
  const uniqueHeaders = new Set();
  for (let index = 0; index < columnCount; index += 1) {
    const original = (rows[0][index] || "").trim() || `Coluna ${index + 1}`;
    let occurrence = (usedHeaders.get(original) || 0) + 1;
    let candidate = occurrence === 1 ? original : `${original} (${occurrence})`;
    while (uniqueHeaders.has(candidate)) {
      occurrence += 1;
      candidate = `${original} (${occurrence})`;
    }
    usedHeaders.set(original, occurrence);
    uniqueHeaders.add(candidate);
    headers.push(candidate);
  }
  const records = rows.slice(1).map((values) =>
    Object.fromEntries(headers.map((header, index) => [header, (values[index] || "").trim()])),
  );
  const widths = rows.map((values) => values.length);
  return { headers, records, delimiter, decimal: detectDecimal(records, delimiter), lines: lines.slice(1), widths: widths.slice(1), headerWidth: widths[0] };
}

/**
 * "1.500" é mil e quinhentos em uma planilha brasileira e um e meio em uma americana.
 * A resposta vem dos valores sem ambiguidade do próprio arquivo; sem nenhum, ";" indica vírgula decimal.
 */
export function detectDecimal(records, delimiter) {
  let comma = false;
  let dot = false;
  for (const record of records) {
    for (const value of Object.values(record)) {
      comma ||= /^\D*\d[\d.]*,\d{1,2}\D*$/.test(value);
      dot ||= /^\D*\d[\d,]*\.\d{1,2}\D*$/.test(value);
      if (comma && dot) return delimiter === ";" ? "," : undefined;
    }
  }
  if (comma || dot) return comma ? "," : ".";
  return delimiter === ";" ? "," : undefined;
}

export function parseNumber(value, decimal) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  let text = String(value ?? "").trim();
  if (!text) return null;
  const isNegative = /^\(.*\)$/.test(text);
  text = text
    .replace(/[()]/g, "")
    .replace(/(?:R\$|US\$|C\$|A\$|BRL|USD|EUR|GBP|CAD|AUD|JPY)/gi, "")
    .replace(/[€£¥₹₩₽$%]/g, "")
    .replace(/[\s\u00a0]/g, "");
  if (!/^[+-]?[\d.,]+$/.test(text) || !/\d/.test(text)) return null;

  // Grupo que começa com zero nunca é milhar: 0.125 é um oitavo, não cento e vinte e cinco.
  if (decimal === "," && /^[+-]?(?!0)\d{1,3}(\.\d{3})+$/.test(text)) text = text.replaceAll(".", "");
  if (decimal === "." && /^[+-]?(?!0)\d{1,3}(,\d{3})+$/.test(text)) text = text.replaceAll(",", "");
  const lastComma = text.lastIndexOf(",");
  const lastDot = text.lastIndexOf(".");
  if (lastComma >= 0 && lastDot >= 0) {
    const decimalSeparator = lastComma > lastDot ? "," : ".";
    const groupingSeparator = decimalSeparator === "," ? "." : ",";
    text = text.split(groupingSeparator).join("");
    if (decimalSeparator === ",") text = text.replace(",", ".");
  } else if (lastComma >= 0) {
    const commaCount = (text.match(/,/g) || []).length;
    text = commaCount > 1 ? text.replace(/,/g, "") : text.replace(",", ".");
  } else if ((text.match(/\./g) || []).length > 1) {
    text = text.replace(/\./g, "");
  }
  const number = Number(text);
  if (!Number.isFinite(number)) return null;
  return isNegative ? -Math.abs(number) : number;
}

export function profileData(headers, records, decimal) {
  const totalCells = headers.length * records.length;
  let missing = 0;
  for (const record of records) {
    for (const header of headers) {
      if (String(record[header] ?? "").trim() === "") missing += 1;
    }
  }
  const numericColumns = headers.filter((header) => {
    const values = records.map((record) => record[header]).filter((value) => String(value ?? "").trim() !== "");
    return values.length > 0 && values.filter((value) => parseNumber(value, decimal) !== null).length / values.length >= 0.8;
  });
  return {
    totalCells,
    missing,
    filled: totalCells - missing,
    integrity: totalCells ? ((totalCells - missing) / totalCells) * 100 : 0,
    numericColumns,
  };
}

export function aggregateBy(records, dimension, measure) {
  const groups = new Map();
  for (const record of records) {
    const category = String(record[dimension] ?? "").trim() || "Sem categoria";
    const value = parseNumber(record[measure]);
    if (value === null) continue;
    groups.set(category, (groups.get(category) || 0) + value);
  }
  return [...groups.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((left, right) => right.value - left.value)
    .slice(0, 10);
}

export function serializeCsv(headers, records, delimiter = ",") {
  const protectFormula = (value) => {
    const text = String(value ?? "");
    // Um número negativo não é fórmula: escapá-lo viraria texto na planilha.
    if (/^-[\d.,]+$/.test(text)) return text;
    return /^[\s\u0000-\u001f]*[=+\-@]/.test(text) ? `'${text}` : text;
  };
  const escape = (value) => `"${protectFormula(value).replace(/"/g, '""')}"`;
  return [headers, ...records.map((record) => headers.map((header) => record[header] ?? ""))]
    .map((row) => row.map(escape).join(delimiter))
    .join("\r\n");
}
