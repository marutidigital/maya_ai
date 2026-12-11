import {composioExecute} from './composio.js';
import {jsonFetch} from './core.js';

const gmailBase = 'https://gmail.googleapis.com/gmail/v1/users/me';
const trim = (value, max) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null;

function mailTitle({sender, subject}) {
  return [subject || '(no subject)', sender && `from ${sender}`].filter(Boolean).join(' ');
}

function createBriefing({unread, estimate, atLeast, important, latest, moreImportant}) {
  const unreadLine = unread !== null ? `You have ${unread} unread ${unread === 1 ? 'email' : 'emails'} in your inbox.`
    : estimate !== null ? `Gmail estimates ${estimate} unread emails in your inbox.`
      : atLeast !== null ? `I found at least ${atLeast} unread emails in your inbox.`
        : 'Gmail did not return an unread count.';
  const importantLine = important.length
    ? `Unread and marked important: ${important.map(mailTitle).join(' · ')}.${moreImportant ? ' There are more marked important in Gmail.' : ''}`
    : 'Gmail found no unread inbox emails marked important.';
  return [unreadLine, importantLine, latest && `Latest inbox email: ${mailTitle(latest)}.`].filter(Boolean).join(' ');
}

export async function mailBriefing(c, workspaceId, question) {
  const wantsLatest = /\b(?:last|latest|most recent)\s+(?:(?:unread|inbox)\s+)?e-?mail\b/i.test(question);
  if (c.googleAccessToken) {
    const headers = {Authorization: `Bearer ${c.googleAccessToken}`};
    const list = (labels, max) => {
      const params = new URLSearchParams({maxResults: String(max)});
      labels.forEach(label => params.append('labelIds', label));
      return jsonFetch(`${gmailBase}/messages?${params}`, {headers});
    };
    const [inbox, important, latest] = await Promise.all([
      jsonFetch(`${gmailBase}/labels/INBOX`, {headers}),
      list(['INBOX', 'UNREAD', 'IMPORTANT'], 3),
      wantsLatest ? list(['INBOX'], 1) : null
    ]);
    const importantIds = (important.messages || []).slice(0, 3).map(item => item.id);
    const latestId = latest?.messages?.[0]?.id;
    const ids = [...new Set([...importantIds, latestId].filter(Boolean))];
    const messages = new Map(await Promise.all(ids.map(async id => {
      const message = await jsonFetch(`${gmailBase}/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`, {headers});
      const header = name => message.payload?.headers?.find(item => item.name.toLowerCase() === name)?.value;
      return [id, {sender: trim(header('from'), 100), subject: trim(header('subject'), 150)}];
    })));
    return createBriefing({unread: count(inbox.messagesUnread), estimate: null, atLeast: null, moreImportant: Boolean(important.nextPageToken),
      important: importantIds.map(id => messages.get(id)), latest: messages.get(latestId)});
  }
  const list = async (query, max_results) => {
    const data = await composioExecute(c, {workspaceId, slug: 'GMAIL_FETCH_EMAILS', args: {query, max_results}});
    if (!Array.isArray(data?.messages) && data?.messages != null) throw new Error('Unexpected Gmail response');
    if (!data || (!('messages' in data) && !('resultSizeEstimate' in data))) throw new Error('Gmail response omitted results');
    return data;
  };
  const [unread, important, latest] = await Promise.all([
    list('in:inbox is:unread', 25),
    list('in:inbox is:unread is:important', 3),
    wantsLatest ? list('in:inbox', 1) : null
  ]);
  const rows = unread.messages || [];
  const truncated = Boolean(unread.nextPageToken || unread.next_page_token) || rows.length >= 25;
  const project = message => ({sender: trim(message.sender || message.from, 100), subject: trim(message.subject, 150)});
  return createBriefing({unread: truncated ? null : rows.length,
    estimate: count(unread.resultSizeEstimate), atLeast: rows.length,
    important: (important.messages || []).slice(0, 3).map(project),
    moreImportant: Boolean(important.nextPageToken || important.next_page_token),
    latest: latest?.messages?.[0] ? project(latest.messages[0]) : null});
}
