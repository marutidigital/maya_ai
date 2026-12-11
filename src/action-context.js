export function describeAction(record, followUp = false) {
  if (record.error) {
    return followUp ? `The ${record.kind === 'call' ? 'call' : 'calendar'} request returned this message: ${record.error}` : record.error;
  }
  if (record.kind === 'call') {
    const reference = record.requestId ? ` Plivo request ID: ${record.requestId}.` : '';
    const message = followUp && record.purpose ? ` Your approved message was “${record.purpose}”.` : '';
    return `Plivo accepted the call to the number ending in ${record.to.slice(-4)}.${message} I don’t have confirmation that anyone answered.${reference}`;
  }
  return `Added “${record.title}” on ${record.date} at ${record.time} (${record.timeZone}).${record.guestInvited ? ' Google Calendar accepted the invitation request.' : ''}`;
}

export function recallAction(question, chat, {pendingCall, pendingMeeting}) {
  const normalized = question.toLowerCase().replace(/['’]/g, '').replace(/[.!?]+$/, '').trim();
  const call = /^(?:call (?:status|update)|(?:im (?:talking|taking|asking)|i (?:mean|meant)) (?:about )?(?:the |that |my )?call|did (?:they|he|she) (?:answer|pick up)|was (?:it|the call) answered|(?:what happened|any update|did it go through).*(?:the|that|my|last) call)$/i.test(normalized);
  const meeting = /^(?:meeting status|did (?:you|maya) (?:add|create) (?:the|that|my) meeting|(?:what happened|any update).*(?:the|that|my) meeting)$/i.test(normalized);
  const generic = /^(?:what (?:happened|happended|happend)|what was the result|any update|how did it go|did it go through)$/i.test(normalized);
  if (!call && !meeting && !generic) return null;
  const latest = chat.findLast(entry => !entry.me);
  const kind = (call || generic) && pendingCall ? 'call' : (meeting || generic) && pendingMeeting ? 'meeting' : null;

  if (kind) {
    if (latest?.actionRecord?.kind === kind && latest.actionRecord.error) {
      return {answer: describeAction(latest.actionRecord, true), actionRecord: latest.actionRecord};
    }
    return {answer: kind === 'call' ? 'The call is still waiting for your confirmation.'
      : 'The calendar meeting is still waiting for your confirmation.'};
  }

  const target = call ? 'call' : meeting ? 'meeting' : null;
  const previous = target ? chat.findLast(entry => entry.actionRecord?.kind === target) : latest;
  if (previous?.actionRecord) {
    return {answer: describeAction(previous.actionRecord, true), actionRecord: previous.actionRecord};
  }
  if (target) return {answer: `I don’t have a ${target === 'call' ? 'call' : 'calendar'} receipt in this conversation.`};
  return null;
}
