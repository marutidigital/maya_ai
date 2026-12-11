import {createHash, randomUUID} from 'node:crypto';
import {Temporal} from '@js-temporal/polyfill';
import {uuid} from './core.js';
import {MayaError} from './maya.js';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const emailPattern = /^[^\s@<>(),;"]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;
const base = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

export function meetingDraft(question, timeZone) {
  const attendee = question.match(/\bwith\s+([^@]+?)(?=\s+(?:in|on|at|for)\b|[?!]|$)/i)?.[1].trim();
  const guestEmail = question.match(/[\p{L}\d._%+-]+@[a-z\d.-]+\.[a-z]{2,}/iu)?.[0] || '';
  const relative = question.match(/\b(today|tomorrow)\b/i)?.[1].toLowerCase();
  let date = question.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0] || '';
  if (!date && relative) {
    date = Temporal.Now.plainDateISO(timeZone).add({days: relative === 'tomorrow' ? 1 : 0}).toString();
  }
  const time = question.match(/\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*([ap])\.?\s*m\.?(?!\w)/i);
  const clockTime = time
    ? `${String(Number(time[1]) % 12 + (time[3].toLowerCase() === 'p' ? 12 : 0)).padStart(2, '0')}:${time[2] || '00'}`
    : question.match(/\b(?:at\s+)?((?:[01]\d|2[0-3]):[0-5]\d)\b/)?.[1] || '';
  return {requestId: randomUUID(), title: attendee && !guestEmail ? `Meeting with ${attendee.slice(0, 150)}` : 'Meeting',
    date, time: clockTime, duration: 30, guestEmail, timeZone};
}

export async function createCalendarEvent(c, workspaceId, timeZone, body) {
  if (!c.googleAccessToken) throw new MayaError(503, 'Connect Google Calendar with event write access to create meetings.');
  if (body.approved !== true || !uuid(body.requestId)) throw new MayaError(400, 'Review and confirm the meeting details first.');
  const title = typeof body.title === 'string' && body.title.trim().length <= 180 ? body.title.trim() : '';
  const date = typeof body.date === 'string' && /^\d{4}-\d\d-\d\d$/.test(body.date) ? body.date : '';
  const time = typeof body.time === 'string' && /^\d\d:\d\d$/.test(body.time) ? body.time : '';
  const duration = Number(body.duration);
  const guest = typeof body.guestEmail === 'string' ? body.guestEmail.trim().toLowerCase() : '';
  if (!title || !date || !time || !Number.isInteger(duration) || duration < 5 || duration > 480 ||
      (guest && (guest.length > 254 || !emailPattern.test(guest)))) {
    throw new MayaError(400, 'Enter a title, valid date and time, a 5–480 minute duration, and a valid guest email if inviting someone.');
  }
  let start;
  try {
    start = Temporal.PlainDateTime.from(`${date}T${time}`).toZonedDateTime(timeZone, {disambiguation: 'reject'});
  } catch {
    throw new MayaError(400, 'Choose a valid, unambiguous time in the workspace timezone.');
  }
  const id = digest([workspaceId, body.requestId.toLowerCase()]).slice(0, 40);
  const fingerprint = digest([title, date, time, duration, guest, timeZone]);
  const event = {
    id, summary: title,
    start: {dateTime: start.toInstant().toString(), timeZone},
    end: {dateTime: start.add({minutes: duration}).toInstant().toString(), timeZone},
    ...(guest ? {attendees: [{email: guest}]} : {}),
    extendedProperties: {private: {mayaFingerprint: fingerprint}}
  };
  const headers = {Authorization: `Bearer ${c.googleAccessToken}`, 'Content-Type': 'application/json'};
  const result = await fetch(`${base}?sendUpdates=${guest ? 'all' : 'none'}`, {
    headers, method: 'POST', body: JSON.stringify(event), redirect: 'error', signal: AbortSignal.timeout(10000)
  });
  if (result.status === 409) {
    const existing = await fetch(`${base}/${id}`, {headers, redirect: 'error', signal: AbortSignal.timeout(10000)});
    if (!existing.ok || (await existing.json()).extendedProperties?.private?.mayaFingerprint !== fingerprint) {
      throw new MayaError(409, 'This meeting request already exists with different details. Check your calendar before starting a new request.');
    }
  } else if (result.status === 401 || result.status === 403) {
    throw new MayaError(503, 'Reconnect Google Calendar with permission to create events.');
  } else if (!result.ok) {
    throw new MayaError(502, 'Google Calendar could not confirm the meeting. You can retry this same request.');
  }
  return {title, date, time, timeZone, guestInvited: Boolean(guest)};
}
