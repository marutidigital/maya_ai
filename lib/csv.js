export function csvEscape(value) {
  let text = String(value ?? '');
  if (/^[\s\u0000-\u001f]*[=+@-]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function makeCSV(rows) {
  const columns = ['name', 'channel', 'stage', 'score', 'requirement'];
  return [columns.join(','), ...rows.map(row => columns.map(key => csvEscape(row[key])).join(','))].join('\r\n');
}
