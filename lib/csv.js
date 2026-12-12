export function csvEscape(value) {
  let text = String(value ?? '');
  if (/^[\s\u0000-\u001f]*[=+@-]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function makeCSV(rows) {
  const columns = ['name', 'channel', 'stage', 'score', 'requirement'];
  return [columns.join(','), ...rows.map(row => columns.map(key => csvEscape(row[key])).join(','))].join('\r\n');
}

function splitCSVLine(line) {
  const cells = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { cur += '"'; i++; }
      else inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

export function parseCSVText(text, maxRows = 200) {
  const lines = String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const headers = splitCSVLine(lines[0]).map(h => h.slice(0, 64)).filter(Boolean);
  if (!headers.length) return [];
  const rows = [];
  for (let i = 1; i < lines.length && rows.length < maxRows; i++) {
    const vals = splitCSVLine(lines[i]);
    const obj = {};
    for (let j = 0; j < headers.length; j++) {
      obj[headers[j]] = String(vals[j] ?? '').slice(0, 500);
    }
    rows.push(obj);
  }
  return rows;
}
