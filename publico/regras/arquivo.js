/** Planilhas brasileiras antigas saem em Windows-1252, não em UTF-8. */
export async function readText(file) {
  const bytes = await file.arrayBuffer();
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new TextDecoder("windows-1252").decode(bytes); }
}
