export function decodeText(buffer) {
  const [a, b, c] = new Uint8Array(buffer);
  if (a === 0xff && b === 0xfe) return new TextDecoder('utf-16le').decode(buffer);
  if (a === 0xfe && b === 0xff) return new TextDecoder('utf-16be').decode(buffer);
  if (a === 0xef && b === 0xbb && c === 0xbf) return new TextDecoder().decode(buffer);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('shift_jis').decode(buffer);
  }
}

/** 見出しを比べるための形。空白・記号・BOM・全角半角・大文字小文字の違いを消す */
export const headerKey = (name) => String(name).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

function delimiterOf(text) {
  const line = (text.match(/^.*[,\t;].*$/m)?.[0] ?? '').replace(/"[^"]*"/g, '');
  const count = (mark) => line.split(mark).length;
  return [',', '\t', ';'].reduce((best, mark) => (count(mark) > count(best) ? mark : best));
}

export function parseCsv(text) {
  text = text.replace(/^\uFEFF/, '');
  const delimiter = delimiterOf(text);
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const endRow = () => {
    row.push(cell);
    if (row.length > 1 || cell) rows.push(row);
    row = [];
    cell = '';
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"' && !cell.trim()) quoted = true;
    else if (c === delimiter) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || (c === '\r' && text[i + 1] !== '\n')) endRow(); // Mac の Excel は CR だけで改行することがある
    else if (c !== '\r') cell += c;
  }
  endRow();
  return rows;
}
