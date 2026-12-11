import test from 'node:test';
import assert from 'node:assert/strict';
import {b4uConversations, b4uMessages, b4uSend} from '../lib/providers.js';

test('B4U.Chat client lists conversations, reads messages, and sends idempotent reply', async t => {
  const realFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = realFetch; });

  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({url: String(url), method: options.method || 'GET', headers: options.headers, body: options.body});
    const path = new URL(url).pathname;
    if (path === '/api/v1/conversations') {
      return new Response(JSON.stringify({
        data: [{id: 'conv-1', contact_id: 'ct-1', status: 'open', last_message_text: 'Hi'}]
      }), {status: 200});
    }
    if (path === '/api/v1/contacts') {
      return new Response(JSON.stringify({
        data: [{id: 'ct-1', name: 'Canada Client', phone: '14165550100'}]
      }), {status: 200});
    }
    if (path === '/api/v1/conversations/conv-1/messages') {
      return new Response(JSON.stringify({
        data: [{id: 'm-1', direction: 'inbound', sender_type: 'contact', content_type: 'text', content_text: 'Hi'}]
      }), {status: 200});
    }
    if (path === '/api/v1/messages') {
      return new Response(JSON.stringify({data: {id: 'm-2', status: 'queued'}}), {status: 200});
    }
    return new Response('Not found', {status: 404});
  };

  const creds = {b4uChatKey: 'wacrm_test_key', b4uChatUrl: 'https://b4u.chat'};
  const convs = await b4uConversations(creds);
  assert.equal(convs.conversations.length, 1);
  assert.equal(convs.conversations[0].name, 'Canada Client');
  assert.equal(convs.conversations[0].phone, '14165550100');

  const msgs = await b4uMessages(creds, 'conv-1');
  assert.equal(msgs.messages[0].text, 'Hi');

  const sent = await b4uSend(creds, {conversationId: 'conv-1', text: 'Hello!', idempotencyKey: 'req-1'});
  assert.equal(sent.data.id, 'm-2');
  const sendCall = calls.find(c => c.method === 'POST');
  assert.equal(sendCall.headers.Authorization, 'Bearer wacrm_test_key');
  assert.equal(sendCall.headers['Idempotency-Key'], 'req-1');
});
