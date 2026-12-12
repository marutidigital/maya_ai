import {MayaError} from '../lib/maya.js';

const invalid = () => new MayaError(400,'Enter valid inputs for this skill.');
const credential = /(?:\bBearer\s+[A-Za-z0-9._~-]{20,}|\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/i;
const fields = {
  'campaign-metrics': ['days','impressions','clicks','spend','leads','qualified','bookings','revenue','profit','attributionVerified'],
  'decision-evidence': ['evidence','permission','consent','financial','external'],
  'lead-evidence': ['requirement','timeline','callback','priceConfirmed'],
  'followup-evidence': ['consent','optOut','responded','attempts','requestedTime']
};
export const inputFields = fields;
const boolean = new Set(['attributionVerified','evidence','permission','consent','financial','external',
  'requirement','timeline','callback','priceConfirmed','optOut','responded','requestedTime']);
const money = new Set(['spend','revenue','profit']);

export function validateInput(skill, raw = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw invalid();
  const names = skill.input === 'notes' ? ['notes'] : fields[skill.input] || [];
  const notesAllowed = skill.id === 'decision-verification';
  if (Object.keys(raw).some(key => !names.includes(key) && !(notesAllowed && key === 'notes'))) throw invalid();
  if (skill.input === 'notes') {
    if (typeof raw.notes !== 'string' || !raw.notes.trim() || Buffer.byteLength(raw.notes) > skill.tokenBudget.inputBytes) throw invalid();
    if (credential.test(raw.notes)) throw new MayaError(400,'Remove credentials from the notes.');
    return {notes:raw.notes.trim()};
  }
  if (skill.input === 'campaign-metrics' && Object.keys(raw).length === 0 && skill.id === 'meta-ads') return {};
  for (const key of names) {
    const value = raw[key];
    if (boolean.has(key) ? typeof value !== 'boolean'
      : typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > 1e9 ||
        (key !== 'profit' && value < 0) || (!money.has(key) && !Number.isInteger(value))) throw invalid();
  }
  if (skill.input === 'campaign-metrics' && (raw.days < 1 || raw.days > 366 || raw.clicks > raw.impressions ||
    raw.qualified > raw.leads || raw.bookings > raw.leads)) throw invalid();
  const input = Object.fromEntries(names.map(name => [name,raw[name]]));
  if (notesAllowed && Object.hasOwn(raw,'notes')) {
    if (typeof raw.notes !== 'string' || !raw.notes.trim() || Buffer.byteLength(raw.notes) > 1800) throw invalid();
    if (credential.test(raw.notes)) throw new MayaError(400,'Remove credentials from the evidence.');
    input.notes = raw.notes.trim();
  }
  return input;
}

export const draftSchema = {
  type:'object',additionalProperties:false,required:['summary','evidence','nextStep'],
  properties:{summary:{type:'string'},evidence:{type:'string'},nextStep:{type:'string'}}
};

export function validateDraft(raw) {
  const keys = draftSchema.required;
  if (!raw || typeof raw !== 'object' || Object.keys(raw).length !== keys.length ||
    keys.some(key => typeof raw[key] !== 'string' || !raw[key].trim() || raw[key].length > 800)) {
    throw new MayaError(502,'The model returned an invalid draft.');
  }
  return {status:'draft',...Object.fromEntries(keys.map(key => [key,raw[key].trim()]))};
}
