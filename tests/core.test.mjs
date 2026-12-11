import test from 'node:test';import assert from 'node:assert/strict';import {createHmac} from 'node:crypto';import {credentials,signatureOK,summarize,makeCSV,clean,uuid,safeContext} from '../lib/core.js';import {demoData} from '../src/demo.js';import {createHandler} from '../api/jarvis.js';
const request=async(body,headers={},method='POST',handler=createHandler({configured:()=>false}))=>{let code=200,out;const res={setHeader(){},status(n){code=n;return this;},json(x){out=x;return this;}};await handler({method,body,headers},res);return {code,out};};
test('demo metrics accurately computed',()=>{assert.deepEqual(summarize(demoData()),{total:6,hot:4,unread:5,tasks:3,won:1});});
test('credentials isolated by tenant and no inherited fallback',()=>{let env={TENANT_SECRETS_JSON:JSON.stringify({a:{openaiKey:'a'},b:{openaiKey:'b'}})};assert.equal(credentials('a',env).openaiKey,'a');assert.deepEqual(credentials('missing',env),{});assert.deepEqual(credentials('__proto__',env),{});});
test('signature verifies raw payload and rejects expired, altered and invalid data',()=>{const now=Date.now(),ts=String(Math.floor(now/1000)),raw='{"a":1}',sig='sha256='+createHmac('sha256','secret').update(`${ts}.${raw}`).digest('hex');assert.ok(signatureOK(raw,ts,sig,'secret',now));assert.ok(!signatureOK(raw+' ',ts,sig,'secret',now));assert.ok(!signatureOK(raw,ts,sig,'secret',now+301000));assert.ok(!signatureOK(raw,ts,'bad','secret',now));assert.ok(!signatureOK(raw,ts,sig,'',now));});
test('csv neutralizes formula injection and escapes quotes',()=>{let x=makeCSV([{name:' =1+1',requirement:'"hello"'}]);assert.ok(x.includes('"\' =1+1"'));assert.ok(x.includes('""hello""'));});
test('text and UUID validation',()=>{assert.equal(clean(' abc '),'abc');assert.throws(()=>clean(' '));assert.throws(()=>clean('123',2));assert.ok(uuid('00000000-0000-4000-8000-000000000001'));assert.ok(!uuid('demo'));});
test('AI context excludes message bodies and secrets',()=>{const x=safeContext(demoData());assert.ok(!('messages'in x));assert.ok(!('connections'in x));assert.equal(x.recentMetrics.hot,4);assert.ok(!JSON.stringify(x).includes('Toronto to Delhi'));assert.ok(!JSON.stringify(x).includes('Aman'));});
test('health works without a database, and live actions fail closed',async()=>{
  assert.deepEqual(await request({action:'health'}),{code:200,out:{ok:true,liveConfigured:false}});
  assert.equal((await request({action:'assistant'})).code,503);
  assert.equal((await request({}, {},'GET')).code,405);
  assert.equal((await request('bad')).code,400);
});
test('live routes require bearer tokens and bridge events require signatures',async()=>{
  const handler=createHandler({configured:()=>true});
  assert.equal((await request({action:'snapshot'}, {}, 'POST',handler)).code,401);
  assert.equal((await request({action:'bridge_ingest',payload:'{"workspace_id":"00000000-0000-4000-8000-000000000001"}'}, {}, 'POST',handler)).code,401);
});
