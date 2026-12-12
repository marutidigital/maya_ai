import {createHash} from 'node:crypto';
import {clean, uuid} from './core.js';
import {MayaError} from './maya.js';

export const FOLLOWUP_ACTION = 'create_internal_followup_task';
export const FOLLOWUP_ATTEMPTS = 3;

export function followupPayload(input, now = Date.now()) {
  if (!uuid(input.lead_id)) throw new MayaError(400, 'Select a workspace lead.');
  if (typeof input.due_at !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(input.due_at)) {
    throw new MayaError(400, 'Use an exact UTC date and time.');
  }
  const due = new Date(input.due_at);
  if (Number.isNaN(+due) || due.toISOString() !== input.due_at ||
      +due <= now || +due > now + 180 * 86400000) {
    throw new MayaError(400, 'Choose a valid date within the next 180 days.');
  }
  return {lead_id: input.lead_id.toLowerCase(), title: clean(input.title, 240), due_at: input.due_at};
}

export function followupHash(workspaceId, payload) {
  return createHash('sha256').update(JSON.stringify([
    FOLLOWUP_ACTION, workspaceId, payload.lead_id, payload.title, payload.due_at
  ])).digest('hex');
}

export function reviewedHash(value) {
  if (typeof value !== 'string' || !/^[0-9a-f]{64}$/.test(value)) {
    throw new MayaError(400, 'Review the exact proposal before continuing.');
  }
  return value;
}

export function assertAutomationEnabled(control) {
  if (control.paused || control.mode !== 'assisted') {
    throw new MayaError(409, 'Automation is paused or in Observe Mode.');
  }
}

export function leadOpen(lead) {
  return Boolean(lead && !['Won','Lost'].includes(lead.stage));
}
