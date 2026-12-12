import {clean, uuid} from '../lib/core.js';
import {MayaError} from '../lib/maya.js';
import {followupPayload, reviewedHash} from '../lib/automation-policy.js';

const names = new Set(['followup_list','followup_propose','followup_review','followup_cancel','followup_control']);
export const isFollowupAction = action => names.has(action);

export async function followupRequest(service, scope, body) {
  const {action} = body;
  if (!service) throw new MayaError(503, 'Follow-ups are unavailable.');
  if (action === 'followup_list') return service.list(scope);
  if (action === 'followup_propose') {
    if (!uuid(body.request_id)) throw new MayaError(400, 'A proposal request ID is required.');
    return service.create(scope, body.request_id.toLowerCase(), followupPayload(body));
  }
  if (action === 'followup_control') {
    const {key,value} = body;
    if (key === 'mode' && ['observe','assisted'].includes(value)) return service.setControl(scope,key,value);
    if (key === 'paused' && typeof value === 'boolean') return service.setControl(scope,key,Number(value));
    throw new MayaError(400, 'Unsupported automation setting.');
  }
  if (!uuid(body.id)) throw new MayaError(400, 'Select a follow-up proposal.');
  const id = body.id.toLowerCase();
  if (action === 'followup_cancel') return service.cancel(scope,id);
  const hash = reviewedHash(body.payload_hash);
  if (body.decision === 'approve') return service.review(scope,id,hash,'approve');
  if (body.decision === 'edit_and_approve') {
    return service.review(scope,id,hash,'approve',{payload: followupPayload(body)});
  }
  if (['reject','needs_info'].includes(body.decision)) {
    const note = body.decision === 'needs_info' || body.note ? clean(body.note,500) : null;
    return service.review(scope,id,hash,body.decision,{note});
  }
  throw new MayaError(400, 'Choose a supported review decision.');
}
