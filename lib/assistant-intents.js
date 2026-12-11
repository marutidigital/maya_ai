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
