import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {runDueFollowups} from '../lib/followup-worker.js';
import {runDueBriefings} from '../skills/briefing-worker.js';
import {dayInZone} from '../skills/executor.js';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {tmpdir} from 'node:os';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {createDatabase} from '../lib/database.js';
import {createStore} from '../lib/store.js';

test('Hostinger-style MariaDB supports scoped sign-in, inbox, quotas and durable follow-ups', {
  skip: process.env.MAYA_MYSQL_INTEGRATION !== '1'
}, async t => {
  assert.equal(process.env.DB_NAME, 'maya_test', 'Run only against the disposable database.');
  const {MAYA_FIXTURE_A: A, MAYA_FIXTURE_B: B} = process.env;
  const database = createDatabase();
  t.after(() => database.close());
  const store = createStore(database);
  assert.equal(await store.ready(), true);

  const runtime = fileURLToPath(new URL('../server.mjs', import.meta.url));
  const bridgeSecret = 'synthetic-bridge-a';
  const child = spawn(process.execPath, [runtime], {
    cwd: tmpdir(), stdio: ['ignore', 'pipe', 'inherit'],
    env: {...process.env, MAYA_LISTEN_HOST: '127.0.0.1', NODE_ENV: 'production', PORT: '0',
      TENANT_SECRETS_JSON: JSON.stringify({[A]: {bridgeSecret,openaiKey:'synthetic-never-call',skillDailyTokenLimit:1}})}
  });
  t.after(async () => {
    const stopped = once(child, 'exit');
    child.kill();
    await stopped;
  });
  const [start] = await once(child.stdout, 'data', {signal: AbortSignal.timeout(5000)});
  const origin = 'http://127.0.0.1:' + start.toString().match(/port (\d+)/)[1];
  const request = async (action, token, body = {}, headers = {}) => {
    const result = await fetch(origin + '/api/jarvis', {
      method: 'POST', headers: {'Content-Type': 'application/json',
        ...(token ? {Authorization: 'Bearer ' + token} : {}), ...headers},
      body: JSON.stringify({action, ...body})
    });
    return {status: result.status, data: await result.json()};
  };

  assert.deepEqual((await request('health')).data, {ok: true, liveConfigured: true});
  const login = async name => {
    const result = await request('login', null,
      {email: name + '@example.invalid', password: 'Synthetic test password 123'});
    assert.equal(result.status, 200);
    return result.data.access_token;
  };
  const ownerA = await login('owner-a');
  const ownerB = await login('owner-b');
  const customerA = await login('customer');
  const viewer = await login('viewer');
  const staff = await login('staff');
  assert.equal((await request('workspaces', ownerA)).data[0].workspaces.id, A);
  assert.equal((await request('workspaces', ownerB)).data[0].workspaces.id, B);
  assert.equal((await request('snapshot', ownerA, {workspace_id: B})).status, 403);
  assert.equal((await request('snapshot', null, {workspace_id: A})).status, 401);
  assert.equal((await request('snapshot', 'x'.repeat(43), {workspace_id: A})).status, 401);

  const csv = {workspace_id:A, filename:'routes.csv', content:'Origin,Destination,Fare\nToronto,Delhi,799'};
  assert.equal((await request('csv_upload', ownerA, csv)).status, 200);
  assert.equal((await request('csv_upload', staff, {...csv, customer_visible:true})).status, 403);
  assert.equal((await request('data_get', ownerB, {workspace_id:A})).status, 403);
  assert.equal((await request('data_get', ownerB, {workspace_id:B})).data.file, null);
  assert.equal((await request('data_get', customerA, {workspace_id:A})).status, 403);
  assert.equal(await store.csv({workspaceId:A,user:await store.auth.verify(customerA)}, true, true), null);
  assert.match((await request('assistant', ownerA, {workspace_id:A, question:'Find Toronto in the CSV'})).data.answer, /799/);
  const original = (await request('data_get', ownerA, {workspace_id:A})).data.file;
  assert.equal((await request('csv_upload', ownerA,
    {...csv, content:'Origin,Destination,Fare\nToronto,Delhi,899', customer_visible:true})).status, 200);
  assert.equal((await request('csv_remove', ownerA, {workspace_id:A, id:original.id})).status, 409);
  assert.match((await request('assistant', customerA, {workspace_id:A, question:'Find Toronto in the catalog'})).data.answer, /899/);
  const latest = (await request('data_get', ownerA, {workspace_id:A})).data.file;
  assert.equal((await request('csv_remove', ownerB, {workspace_id:B, id:latest.id})).status, 409);
  assert.equal((await request('csv_remove', ownerA, {workspace_id:A, id:latest.id})).status, 200);
  assert.match((await request('assistant', ownerA, {workspace_id:A, question:'Find Toronto in the CSV'})).data.answer, /Upload a CSV/);
  assert.equal((await request('assistant', ownerA, {workspace_id:A, question:'Remember that Maya should check the itinerary'})).status, 200);
  assert.equal((await request('data_get', staff, {workspace_id:A})).data.notes, '');
  assert.match((await request('assistant', ownerA, {workspace_id:A, question:'Show my memory'})).data.answer, /check the itinerary/);
  assert.equal((await request('memory_save', ownerA, {workspace_id:A, notes:''})).status, 200);
  assert.match((await request('assistant', ownerA, {workspace_id:A, question:'Show my memory'})).data.answer, /empty/);

  const mailbox = {workspaceId:A,user:await store.auth.verify(ownerA)};
  const other = {workspaceId:B,user:await store.auth.verify(ownerB)};
  const challenge = Buffer.alloc(32, 5);
  assert.equal(await store.beginGmail(mailbox, challenge), true);
  assert.equal(await store.consumeGmail(other, challenge), false);
  assert.equal(await store.consumeGmail(mailbox, challenge), true);
  assert.equal(await store.consumeGmail(mailbox, challenge), false);
  const connectionId = randomUUID();
  assert.equal(await store.saveGmail(mailbox, challenge, connectionId, 'synthetic@example.invalid', 'fixture-ciphertext'), true);
  assert.equal((await store.gmailConnection(mailbox)).connection_id, connectionId);
  assert.equal(await store.gmailConnection(other), null);
  const trashId = Buffer.alloc(32, 7);
  const targetHash = Buffer.alloc(32, 8);
  assert.equal(await store.claimTrash(other, trashId, targetHash, connectionId), false);
  assert.equal(await store.claimTrash(mailbox, trashId, targetHash, connectionId), true);
  assert.equal(await store.claimTrash(mailbox, trashId, targetHash, connectionId), false);
  await store.finishTrash(mailbox, trashId, 'succeeded');
  await store.disconnectGmail(mailbox);
  assert.equal(await store.gmailConnection(mailbox), null);

  const lead = {name: "Prospéct 'A' 李", channel: 'Website', requirement: "Quote 'help'"};
  const creation = await request('lead_create', ownerA, {workspace_id: A, ...lead});
  assert.equal(creation.status, 200);
  const [created] = creation.data;
  assert.equal((await request('lead_stage', ownerB, {workspace_id: B, id: created.id, stage: 'Won'})).status, 404);
  assert.equal((await request('lead_stage', viewer, {workspace_id: A, id: created.id, stage: 'Won'})).status, 403);
  assert.equal((await request('lead_stage', ownerA, {workspace_id: A, id: created.id, stage: 'Qualified'})).status, 200);
  assert.equal((await request('lead_stage', ownerA, {workspace_id: A, id: created.id, stage: 'Qualified'})).status, 200);
  assert.deepEqual((await request('snapshot', ownerB, {workspace_id: B})).data.leads, []);

  const task = await request('task_create', ownerA, {workspace_id: A, title: 'Call reminder',
    due_at: '2027-01-01T00:00:00.000Z'});
  assert.equal(task.status, 200);
  assert.equal((await request('task_toggle', ownerA, {workspace_id: A, id: task.data[0].id, done: true})).status, 200);

  const timestamp = String(Math.floor(Date.now() / 1000));
  const payload = JSON.stringify({workspace_id: A, channel: 'WhatsApp', external_id: 'fixture-01',
    sender: 'Synthetic visitor', body: 'Synthetic WhatsApp enquiry'});
  const signature = key => ({'x-bridge-timestamp': timestamp,
    'x-bridge-signature': 'sha256=' + createHmac('sha256', key).update(timestamp + '.' + payload).digest('hex')});
  assert.equal((await request('bridge_ingest', null, {payload}, signature('wrong'))).status, 401);
  const ingress = await Promise.all(Array.from({length: 3},
    () => request('bridge_ingest', null, {payload}, signature(bridgeSecret))));
  assert.ok(ingress.every(result => result.status === 200));
  assert.equal(ingress.filter(result => result.data.inserted).length, 1);
  const snapshot = (await request('snapshot', ownerA, {workspace_id: A})).data;
  assert.equal(snapshot.leads[0].name, lead.name);
  assert.equal(snapshot.leads[0].stage, 'Qualified');
  assert.equal(snapshot.tasks[0].due_at, '2027-01-01T00:00:00.000Z');
  assert.equal(snapshot.tasks[0].done, 1);
  assert.equal(snapshot.messages.length, 1);
  assert.equal((await request('message_read', ownerA, {workspace_id: A, id: snapshot.messages[0].id})).status, 200);
  assert.equal((await request('snapshot', ownerA, {workspace_id: A})).data.messages[0].read, 1);
  const customer = (await request('snapshot', customerA, {workspace_id: A})).data;
  assert.equal(customer.role, 'customer');
  for (const section of ['messages','leads','tasks']) assert.equal(customer[section], undefined);
  assert.equal((await request('provider_usage', customerA, {workspace_id: A})).status, 403);

  const [uA, uB, customerUser] = await Promise.all([ownerA, ownerB, customerA].map(store.auth.verify));
  const scope = {user: uA, workspaceId: A};
  const claims = await Promise.all(Array.from({length: 7}, () => store.reserve(scope, 'assistant')));
  assert.equal(claims.filter(claim => claim.status === 'reserved').length, 2);
  assert.equal(claims.filter(claim => claim.status === 'limited').length, 5);
  await store.finish(scope, claims.find(claim => claim.status === 'reserved').id, 'succeeded', 29);
  const usage = (await request('provider_usage', ownerA, {workspace_id: A})).data;
  assert.equal(usage.find(row => row.operation === 'assistant').attempts, 2);
  assert.equal(Number(usage.find(row => row.operation === 'assistant').units), 29);
  assert.equal((await store.reserve({user: uA, workspaceId: B}, 'assistant')).status, 'denied');
  assert.equal((await store.reserve({user: customerUser, workspaceId: A}, 'web_search')).status, 'denied');
  assert.equal((await store.reserve({user: uB, workspaceId: B}, 'assistant')).status, 'reserved');

  const controls = await request('followup_list', ownerA, {workspace_id:A});
  assert.equal(controls.status,200);
  assert.equal(controls.data.control.mode,'assisted');
  assert.equal((await request('followup_list',customerA,{workspace_id:A})).status,403);
  assert.equal((await request('followup_list',ownerB,{workspace_id:A})).status,403);
  const timestampIn = delayMs => new Date(Date.now()+delayMs).toISOString();
  const proposalData = {workspace_id:A,lead_id:created.id,request_id:randomUUID(),
    title:'Internal follow-up: review itinerary',due_at:timestampIn(1800)};
  const [first,duplicate] = await Promise.all([
    request('followup_propose',ownerA,proposalData),request('followup_propose',ownerA,proposalData)]);
  assert.equal(first.status,200);
  assert.deepEqual(first.data,duplicate.data);
  assert.equal((await request('followup_propose',ownerA,{...proposalData,title:'Changed after a retry'})).status,409);

  const getProposal = async id => (await request('followup_list',ownerA,{workspace_id:A}))
    .data.proposals.find(proposal => proposal.id === id);
  const approved = await getProposal(first.data.id);
  const review = {workspace_id:A,id:approved.id,payload_hash:approved.payload_hash,decision:'approve'};
  assert.equal((await request('followup_review',ownerB,review)).status,403);
  assert.equal((await request('followup_review',staff,review)).status,403);
  assert.equal((await request('followup_review',ownerA,{...review,payload_hash:'0'.repeat(64)})).status,409);
  assert.equal((await request('followup_review',ownerA,{...review,decision:'needs_info',note:'Please clarify the goal.'})).status,200);
  assert.equal((await getProposal(approved.id)).status,'needs_info');
  const revised = {...proposalData,id:approved.id,payload_hash:approved.payload_hash,decision:'edit_and_approve',
    title:'Internal follow-up: confirm proposed itinerary',due_at:timestampIn(1800)};
  assert.equal((await request('followup_review',ownerA,revised)).status,200);
  assert.notEqual((await getProposal(approved.id)).payload_hash,approved.payload_hash);
  assert.equal((await request('followup_review',ownerA,review)).status,409);
  assert.equal((await runDueFollowups(database)).completed,0);
  assert.equal((await request('followup_control',ownerA,{workspace_id:A,key:'paused',value:true})).status,200);
  assert.equal((await request('followup_control',ownerA,{workspace_id:A,key:'paused',value:true})).status,200);
  assert.equal((await request('followup_list',ownerA,{workspace_id:A})).data.audit
    .filter(row => row.event === 'paused').length,1);
  await delay(1900);
  assert.equal((await runDueFollowups(database)).completed,0);
  assert.equal((await request('followup_control',ownerA,{workspace_id:A,key:'paused',value:false})).status,200);
  const executions = await Promise.all([runDueFollowups(database),runDueFollowups(database)]);
  assert.equal(executions.reduce((sum,result) => sum+result.completed,0),1);
  assert.equal((await getProposal(approved.id)).job_state,'completed');
  const afterRun = await request('snapshot',ownerA,{workspace_id:A});
  assert.equal(afterRun.data.tasks.filter(item => item.title === revised.title).length,1);
  assert.ok((await request('followup_list',ownerA,{workspace_id:A})).data.audit.some(row => row.event === 'task_created'));

  async function schedule(title, leadId = created.id) {
    const proposal = await request('followup_propose',ownerA,{workspace_id:A,lead_id:leadId,
      request_id:randomUUID(),title,due_at:timestampIn(1500)});
    assert.equal(proposal.status,200);
    const row = await getProposal(proposal.data.id);
    assert.equal((await request('followup_review',ownerA,{workspace_id:A,id:row.id,
      payload_hash:row.payload_hash,decision:'approve'})).status,200);
    return row.id;
  }
  const cancelled = await schedule('Cancel me');
  assert.equal((await request('followup_cancel',ownerA,{workspace_id:A,id:cancelled})).status,200);
  const closedLead = (await request('lead_create',ownerA,{workspace_id:A,...lead,name:'Lead to close'})).data[0].id;
  const blocked = await schedule('Lead will close',closedLead);
  assert.equal((await request('lead_stage',ownerA,{workspace_id:A,id:closedLead,stage:'Won'})).status,200);
  const failing = await schedule('Synthetic failing task');
  const abandoned = await schedule('Recover abandoned lease');
  const waiting = await schedule('Wait for workspace lease');
  await database.query(`UPDATE followup_jobs SET state='leased',lease_id=?,
    lease_until=UTC_TIMESTAMP(3)+INTERVAL 10 SECOND,attempts=1 WHERE workspace_id=? AND proposal_id=?`,
  [randomUUID(),A,abandoned]);
  await delay(1630);
  assert.deepEqual(await runDueFollowups(database), {completed:0,cancelled:0,retry:0,dead:0,skipped:0});
  assert.equal((await getProposal(waiting)).job_state,'queued');
  await database.query('UPDATE followup_jobs SET lease_until=UTC_TIMESTAMP(3) WHERE workspace_id=? AND proposal_id=?',
    [A,abandoned]);
  const failingDatabase = {...database,transaction: run => database.transaction(query => run((sql, values) => {
    if (sql.startsWith('INSERT INTO tasks') && values[2] === 'Synthetic failing task') {
      throw new Error('Synthetic database failure');
    }
    return query(sql,values);
  }))};
  const recovery = await runDueFollowups(failingDatabase);
  assert.equal(recovery.retry,1);
  assert.equal(recovery.completed,2);
  assert.equal((await getProposal(blocked)).result_code,'lead_closed');
  assert.equal((await getProposal(abandoned)).attempts,2);
  const retry = await getProposal(failing);
  assert.equal(retry.job_state,'retry');
  assert.ok(Date.parse(retry.available_at) > Date.now()+10000);
  for (let retryNumber=0; retryNumber<2; retryNumber++) {
    await database.query('UPDATE followup_jobs SET available_at=UTC_TIMESTAMP(3) WHERE workspace_id=? AND proposal_id=?',[A,failing]);
    await runDueFollowups(failingDatabase);
  }
  assert.equal((await getProposal(failing)).job_state,'dead');
  assert.equal((await getProposal(cancelled)).job_state,'cancelled');

  const catalog = (await request('skill_catalog',ownerA,{workspace_id:A})).data;
  assert.equal(catalog.skills.length,34);
  assert.equal(catalog.skills.find(skill => skill.id === 'travel').enabled,true);
  assert.equal(catalog.skills.find(skill => skill.id === 'fact-checking').retired,true);
  assert.equal((await request('skill_catalog',customerA,{workspace_id:A})).status,403);
  assert.equal((await request('skill_catalog',viewer,{workspace_id:A})).status,403);
  assert.equal((await request('skill_catalog',ownerB,{workspace_id:A})).status,403);
  const enabling = {workspace_id:A,skill_id:'google-ads',enabled:true};
  assert.equal((await request('skill_configure',staff,enabling)).status,403);
  assert.equal((await request('skill_configure',ownerA,{...enabling,skill_id:'workspace-authorization'})).status,404);
  assert.equal((await request('skill_configure',ownerA,enabling)).status,200);
  assert.equal((await request('skill_catalog',ownerB,{workspace_id:B})).data.skills.find(skill => skill.id === 'google-ads').enabled,false);
  const overBudget = {workspace_id:A,skill_id:'professional-talking',request_id:randomUUID(),input:{notes:'Synthetic English greeting'}};
  assert.equal((await request('skill_run',ownerA,overBudget)).status,429);

  const briefRequest = {workspace_id:A,skill_id:'morning-briefing',request_id:randomUUID(),input:{}};
  const double = await Promise.all([request('skill_run',ownerA,briefRequest),request('skill_run',ownerA,briefRequest)]);
  const brief = double.find(response => response.status === 200 && !response.data.replayed);
  assert.ok(brief);
  assert.equal(double.filter(response => response.status === 409 || response.data.replayed).length,1);
  assert.equal((await request('skill_run',ownerA,briefRequest)).data.replayed,true);
  assert.match(brief.data.result.summary,/1 open leads/);
  const saved = await request('skill_run',ownerA,{...briefRequest,request_id:randomUUID()});
  assert.equal(saved.data.result.cached,true);
  assert.equal((await request('skill_feedback',ownerA,{workspace_id:A,request_id:briefRequest.request_id,rating:'helpful'})).status,200);
  assert.equal((await request('skill_feedback',ownerB,{workspace_id:B,request_id:briefRequest.request_id,rating:'helpful'})).status,404);
  const afterFeedback = (await request('skill_catalog',ownerA,{workspace_id:A})).data;
  assert.equal(Number(afterFeedback.skills.find(skill => skill.id === 'morning-briefing').stats.helpful),1);
  assert.equal((await request('assistant',ownerA,{workspace_id:A,question:'Show me morning briefing?'})).data.mode,'workspace-skill');
  assert.equal((await request('skill_configure',ownerA,{workspace_id:A,skill_id:'morning-briefing',enabled:false})).status,200);
  assert.equal((await request('skill_run',ownerA,briefRequest)).status,409);
  assert.equal((await request('skill_configure',ownerA,{workspace_id:A,skill_id:'morning-briefing',enabled:true})).status,200);

  const tomorrow = new Date(Date.now()+2*24*60*60*1000);
  tomorrow.setUTCHours(12,0,0,0);
  const generated = await Promise.all([runDueBriefings(database,tomorrow),runDueBriefings(database,tomorrow)]);
  assert.equal(generated.reduce((total,result) => total+result.ready,0),2);
  const workspaceTime = (await store.workspace(scope)).workspaces.timezone;
  const date = dayInZone(workspaceTime,tomorrow);
  const rows = await database.query('SELECT COUNT(*) AS total FROM skill_briefings WHERE local_day=?',[date]);
  assert.equal(rows[0].total,2);

  assert.equal((await request('logout', ownerA)).status, 200);
  assert.equal((await request('snapshot', ownerA, {workspace_id: A})).status, 401);
  assert.deepEqual(await store.workspaceData(scope), {leads: [], messages: [], tasks: []});
  assert.equal((await store.reserve(scope, 'assistant')).status, 'denied');
  const wrongPassword = {email: 'unknown@example.invalid', password: 'synthetic wrong password'};
  const attempts = await Promise.all(Array.from({length: 7}, () => request('login', null, wrongPassword)));
  assert.ok(attempts.filter(result => result.status === 429).length >= 2);
  assert.ok(attempts.filter(result => result.status === 401).length >= 3);
});
