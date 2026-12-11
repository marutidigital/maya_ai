export const asksToReadEmail = text =>
  /\b(?:e-?mails?|gmail|mail)\b/i.test(text) &&
  /\b(?:check|read|show|find|look|summari[sz]e|latest|last|recent|unread|important|any|have|anything|how many)\b/i.test(text) &&
  !/\b(?:draft|write|send|reply|delete|archive|mark)\b/i.test(text);

export const asksForMeeting = text =>
  /\b(?:add|create|book|schedule|set up|put)\b.{0,80}\b(?:meeting|appointment|event|calendar)\b/i.test(text) &&
  !/\b(?:cancel|reschedule|move|delete|how (?:do|can) (?:i|we))\b/i.test(text);

export const asksToCall = text =>
  /^(?:(?:(?:can|could|would|will) you|please|i need you to|i want you to)\s+)*(?:call|dial|ring|phone|(?:make|place) a call)(?:\s|[.!?]|$)/i.test(text);

export const internationalNumber = text => text.match(/\+[1-9](?:[ ().-]*\d){6,14}(?![\d-])/);

export function callDetails(question) {
  const phone = internationalNumber(question) || question.match(/(?<![\d+])\d(?:[ ().-]*\d){6,14}(?!\d)/);
  const to = phone ? phone[0].replace(/[^+\d]/g, '') : '';
  let purpose = phone ? question.slice(phone.index + phone[0].length) : '';
  purpose = purpose.replace(/^[\s,.;:-]*(?:and\s+)?(?:say\s+|tell (?:them|her|him)\s+|to\s+)?/i, '').trim();
  const meeting = purpose.match(/^ask (?:them |her |him )?for a meeting\b(.*)$/i);
  if (meeting) purpose = `Would you be available for a meeting${meeting[1].replace(/[?!.]+$/, '')}?`;
  return {to, purpose: purpose.slice(0, 400)};
}
