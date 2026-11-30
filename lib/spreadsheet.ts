/** Small deterministic spreadsheet engine. Formulas never execute JavaScript or network requests. */
export function calculateSheet(rows: string[][]): string[][] {
  const memo = new Map<string, string>(),
    active = new Set<string>();
  let operations = 0;
  function cell(row: number, col: number): string {
    const key = row + ':' + col;
    if (memo.has(key)) return memo.get(key)!;
    if (active.size > 100) return '#LIMIT!';
    if (++operations > 50000) return '#LIMIT!';
    if (row < 0 || row >= rows.length || col < 0 || col >= rows[row].length) return '#REF!';
    if (active.has(key)) return '#CYCLE!';
    const raw = rows[row][col];
    if (!raw.startsWith('=')) return raw;
    active.add(key);
    let output: string;
    try {
      const source = raw.slice(1).toUpperCase();
      const tokens = source.match(/\d*\.?\d+(?:E[+-]?\d+)?|[A-Z]+\d+|[A-Z]+|[()+\-*/,:]/g) || [];
      if (tokens.join('') !== source.replace(/\s/g, '') || tokens.length > 250)
        throw Error('#ERROR!');
      let pos = 0,
        depth = 0;
      function reference(ref: string) {
        const m = /^([A-Z]+)(\d+)$/.exec(ref);
        if (!m) throw Error('#REF!');
        let col = 0;
        for (const char of m[1]) col = col * 26 + char.charCodeAt(0) - 64;
        return [Number(m[2]) - 1, col - 1];
      }
      function number(s: string) {
        if (s.startsWith('#')) throw Error(s);
        const n = Number(s || '0');
        if (!Number.isFinite(n)) throw Error('#VALUE!');
        return n;
      }
      function atom(): number {
        if (++depth > 50) throw Error('#LIMIT!');
        let result: number;
        const token = tokens[pos++];
        if (token === '+' || token === '-') result = (token === '-' ? -1 : 1) * atom();
        else if (token === '(') {
          result = expression();
          if (tokens[pos++] !== ')') throw Error('#ERROR!');
        } else if (/^[A-Z]+\d+$/.test(token || '')) {
          const [r, c] = reference(token);
          result = number(cell(r, c));
        } else if (['SUM', 'AVERAGE', 'MIN', 'MAX', 'COUNT'].includes(token)) {
          if (tokens[pos++] !== '(') throw Error('#ERROR!');
          const values: number[] = [];
          while (tokens[pos] !== ')') {
            if (/^[A-Z]+\d+$/.test(tokens[pos] || '') && tokens[pos + 1] === ':') {
              const [r1, c1] = reference(tokens[pos]);
              const [r2, c2] = reference(tokens[pos + 2]);
              pos += 3;
              if (r2 < r1 || c2 < c1 || (r2 - r1 + 1) * (c2 - c1 + 1) > 2400)
                throw Error('#LIMIT!');
              for (let r = r1; r <= r2; r++)
                for (let c = c1; c <= c2; c++) values.push(number(cell(r, c)));
            } else values.push(expression());
            if (tokens[pos] !== ',') break;
            pos++;
          }
          if (tokens[pos++] !== ')' || !values.length) throw Error('#ERROR!');
          result =
            token === 'COUNT'
              ? values.length
              : token === 'MIN'
                ? Math.min(...values)
                : token === 'MAX'
                  ? Math.max(...values)
                  : values.reduce((a, b) => a + b, 0) / (token === 'AVERAGE' ? values.length : 1);
        } else {
          if (!/^\d*\.?\d+(?:E[+-]?\d+)?$/.test(token || '')) throw Error('#ERROR!');
          result = number(token);
        }
        depth--;
        return result;
      }
      function product(): number {
        let n = atom();
        while (tokens[pos] === '*' || tokens[pos] === '/') {
          const op = tokens[pos++],
            value = atom();
          if (op === '/' && value === 0) throw Error('#DIV/0!');
          n = op === '*' ? n * value : n / value;
        }
        return n;
      }
      function expression(): number {
        let n = product();
        while (tokens[pos] === '+' || tokens[pos] === '-') {
          const op = tokens[pos++],
            value = product();
          n = op === '+' ? n + value : n - value;
        }
        return n;
      }
      const result = expression();
      if (pos !== tokens.length || !Number.isFinite(result)) throw Error('#ERROR!');
      output = String(Number(result.toPrecision(12)));
    } catch (e) {
      output = e instanceof Error && /^#[A-Z0-9/]+!$/.test(e.message) ? e.message : '#ERROR!';
    }
    active.delete(key);
    memo.set(key, output);
    return output;
  }
  return rows.map((row, r) => row.map((_, c) => cell(r, c)));
}
export function parseCsv(
  source: string,
  limits: { maxBytes?: number; maxRows?: number; maxColumns?: number; maxCellLength?: number } = {},
): string[][] {
  const { maxBytes = 300000, maxRows = 201, maxColumns = 12, maxCellLength = 1000 } = limits;
  if (new TextEncoder().encode(source).length > maxBytes)
    throw Error(`CSV must be under ${Math.floor(maxBytes / 1000)} KB`);
  source = source.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [],
    value = '',
    quoted = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === '"') {
      if (quoted && source[i + 1] === '"') {
        value += '"';
        i++;
      } else if (quoted) quoted = false;
      else if (value === '') quoted = true;
      else throw Error('Invalid CSV quotes');
    } else if (c === ',' && !quoted) {
      row.push(value);
      value = '';
    } else if ((c === '\n' || c === '\r') && !quoted) {
      if (c === '\r' && source[i + 1] === '\n') i++;
      row.push(value);
      if (row.length > maxColumns) throw Error('CSV has too many columns');
      rows.push(row);
      row = [];
      value = '';
    } else value += c;
    if (value.length > maxCellLength || row.length >= maxColumns || rows.length > maxRows)
      throw Error(
        `CSV limits: ${maxColumns} columns, ${maxRows - 1} data rows, ${maxCellLength} characters per cell`,
      );
  }
  if (quoted) throw Error('Unclosed CSV quote');
  if (value || row.length) {
    row.push(value);
    if (row.length > maxColumns || rows.length >= maxRows)
      throw Error('CSV has too many columns or rows');
    rows.push(row);
  }
  return rows;
}
export function exportCsv(headers: string[], cells: string[][]): string {
  function quote(value: string) {
    const safe =
      /^[\t\r\n ]*[=+@-]/.test(value) && !/^[-+]?\d*\.?\d+$/.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  }
  return [headers, ...calculateSheet(cells)].map((row) => row.map(quote).join(',')).join('\r\n');
}
export function columnLabel(index: number) {
  let out = '';
  for (let n = index + 1; n; n = Math.floor((n - 1) / 26))
    out = String.fromCharCode(65 + ((n - 1) % 26)) + out;
  return out;
}
