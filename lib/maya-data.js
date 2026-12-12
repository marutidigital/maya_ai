import {randomUUID} from 'node:crypto';
import {MayaError} from './maya.js';

export const MAX_CSV_BYTES = 256 * 1024;
const maxRows = 1000;
const maxColumns = 20;
const maxCell = 500;

export function parseCSV(input) {
  if (typeof input !== 'string' || !input.trim()) throw new MayaError(400, 'Choose a CSV file with a header and at least one row.');
  if (Buffer.byteLength(input) > MAX_CSV_BYTES) throw new MayaError(413, 'Choose a CSV file up to 256 KB.');
  if (input.includes('\u0000')) throw new MayaError(400, 'Save the file as a UTF-8 CSV.');
  const rows = [];
  let row = [], cell = '', state = 'start';
  const malformed = () => new MayaError(400, 'Check CSV quotes and make sure every row has the same columns.');
  const addCell = () => {
    if (row.length === maxColumns || cell.length > maxCell) {
      throw new MayaError(400, 'Use up to 20 columns and 500 characters per cell.');
    }
    row.push(cell.trim());
    cell = '';
    state = 'start';
  };
  const addRow = () => {
    addCell();
    if (row.length > 1 || row[0]) rows.push(row);
    if (rows.length > maxRows + 1) throw new MayaError(400, 'Use up to 1,000 rows per CSV.');
    row = [];
  };
  const text = input.replace(/^\uFEFF/, '');
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (state === 'quoted') {
      if (char !== '"') cell += char;
      else if (text[index + 1] === '"') { cell += '"'; index++; }
      else state = 'closed';
    } else if (char === ',') addCell();
    else if (char === '\n' || char === '\r') {
      addRow();
      if (char === '\r' && text[index + 1] === '\n') index++;
    } else if (char === '"' && state === 'start') state = 'quoted';
    else {
      if (char === '"' || state === 'closed') throw malformed();
      cell += char;
      state = 'plain';
    }
  }
  if (state === 'quoted') throw malformed();
  if (row.length || cell || state === 'closed') addRow();
  const [headers, ...records] = rows;
  if (!headers || !records.length) throw new MayaError(400, 'Include column headers and at least one data row.');
  if (headers.some(header => !header) || new Set(headers.map(header => header.toLowerCase())).size !== headers.length) {
    throw new MayaError(400, 'Each CSV column needs a unique header.');
  }
  if (records.some(record => record.length !== headers.length)) throw malformed();
  return {headers, records};
}

const ignored = new Set('a all an and are about at can catalog catalogue count csv data dataset do does find for from give have in is it list look lookup me my of on or our please records rows search show tell the to up us what which with you how many'.split(' '));
const normalized = value => value.normalize('NFKC').toLocaleLowerCase();
const words = value => normalized(value).match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?:[.-][\p{L}\p{N}\p{M}]+)*/gu) || [];

export function searchCSV(source, question, explicit) {
  if (!source) return explicit ? 'Upload a CSV in Business → Data to search your records.' : null;
  const keys = [...new Set(words(question).filter(word => !ignored.has(word)))];
  const {headers, records} = source.content;
  if (!keys.length && !explicit) return null;
  if (!keys.length && /\b(?:how many|count)\b/i.test(question)) {
    return `${source.filename} contains ${records.length} data ${records.length === 1 ? 'row' : 'rows'}.`;
  }
  const fields = headers.flatMap((header, i) => {
    const terms = words(header).filter(word => !ignored.has(word));
    return terms.length && terms.every(word => keys.includes(word)) ? [i] : [];
  });
  const filters = keys.filter(word => !fields.some(i => words(headers[i]).includes(word)));
  if (!explicit && !filters.length) return null;
  const matches = records.filter(row => {
    const values = row.flatMap(words);
    return filters.every(term => values.some(value => value === term ||
      (explicit && term.length >= 3 && value.startsWith(term))));
  });
  if (!matches.length) return explicit ? `No matching rows in ${source.filename}. Try a name, value or code from the file.` : null;
  const columns = fields.length ? fields : headers.map((_, i) => i);
  const lines = matches.slice(0, 5).map(row =>
    columns.slice(0, 8).map(i => `${headers[i].slice(0, 60)}: ${row[i].slice(0, 120)}`).join(' · '));
  return [`${source.filename} · ${matches.length} matching ${matches.length === 1 ? 'row' : 'rows'}${matches.length > 5 ? ' (first 5 shown)' : ''}`,
    ...lines.map(line => '• ' + line)].join('\n').slice(0, 4800);
}

export const dataActions = new Set(['data_get','csv_upload','csv_remove','memory_save']);

export async function dataRequest(store, scope, body) {
  if (body.action === 'data_get') {
    const [file, notes] = await Promise.all([store.csv(scope), store.memory(scope)]);
    return {file, notes};
  }
  if (body.action === 'csv_upload') {
    if (typeof body.filename !== 'string' || !/^[^/\\\x00-\x1f]{1,116}\.csv$/i.test(body.filename)) {
      throw new MayaError(400, 'Choose a .csv file with a filename up to 120 characters.');
    }
    const content = parseCSV(body.content);
    if (!await store.saveCSV(scope, randomUUID(), body.filename, content, body.customer_visible === true)) {
      throw new MayaError(403, 'Only the workspace owner can share a CSV with customers.');
    }
  } else if (body.action === 'csv_remove') {
    if (!await store.removeCSV(scope, body.id)) throw new MayaError(409, 'The active CSV changed. Reload Data and try again.');
  } else if (body.action === 'memory_save') {
    if (typeof body.notes !== 'string' || body.notes.length > 4000) throw new MayaError(400, 'Use up to 4,000 characters for memory.');
    if (!await store.saveMemory(scope, body.notes.trim())) throw new MayaError(403, 'Memory access unavailable.');
  }
  return {ok: true};
}
