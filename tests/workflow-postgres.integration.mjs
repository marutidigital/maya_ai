import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import pg from 'pg';
import {createWorkflowDashboard, readWorkflowRows} from '../lib/workflow-dashboard.js';

test('the n8n dashboard queries work against the supplied PostgreSQL shape and restricted reader', {
  skip: !process.env.MAYA_TEST_PG_SOCKET
}, async t => {
  const host = process.env.MAYA_TEST_PG_SOCKET;
  assert.match(host, /^\/tmp\/maya-workflow\.[\w]+\/socket$/);
  const connection = {host, port: 45432, database: 'postgres'};
  const admin = new pg.Pool({...connection, user: process.env.MAYA_TEST_PG_USER});
  const reader = new pg.Pool({...connection, user: 'maya_dashboard_reader'});
  t.after(() => Promise.all([admin.end(), reader.end()]));

  await admin.query(`
    CREATE TABLE public.leads (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), lead_code text, name text, source text,
      destination text, campaign text, status text, temperature text, priority text, created_at timestamptz,
      phone text, email text
    );
    CREATE TABLE public.tasks (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text, due_at timestamptz, status text);
    CREATE TABLE public.chat_messages (role text, content text, created_at timestamptz);
    ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
    CREATE VIEW public.dashboard_kpis AS SELECT
      12::bigint AS total_leads, 2::bigint AS hot_leads, 1::bigint AS warm_leads, 9::bigint AS cold_leads,
      4::bigint AS bookings_confirmed, 1::bigint AS overdue_followups, 1::bigint AS due_today_followups,
      20.5::numeric AS total_ad_spend, 6::bigint AS total_ad_leads, 3.42::numeric AS blended_cost_per_lead;
    CREATE VIEW public.ads_summary AS SELECT 'Meta'::text AS platform, 20.5::numeric AS spend,
      34::bigint AS clicks, 6::bigint AS leads, 3.42::numeric AS cost_per_lead;
    CREATE VIEW public.follow_ups_live AS SELECT
      '00000000-0000-4000-8000-000000000001'::uuid AS id, 'L104'::text AS lead_code, 'Synthetic'::text AS name,
      DATE '2026-12-12' AS due_date, 'Check itinerary'::text AS next_action,
      'Pending'::text AS live_status, 'Staff'::text AS assigned_to, 'private-phone'::text AS phone;
    INSERT INTO public.leads (lead_code, name, destination, created_at, phone, email)
      VALUES ('L104', 'Synthetic', 'Delhi', now(), 'private-phone', 'private-email');
    INSERT INTO public.tasks (title, due_at, status) VALUES ('Review quote', now(), 'pending');
    INSERT INTO public.chat_messages (role, content, created_at) VALUES
      ('user', 'private-body-only', now()), ('user', 'old-private-body', now() - interval '40 days');
  `);
  await admin.query(await readFile(new URL('../database/workflow-dashboard-reader.sql', import.meta.url), 'utf8'));
  await admin.query('ALTER ROLE maya_dashboard_reader LOGIN');
  const run = createWorkflowDashboard((_, sql, params) => readWorkflowRows(reader, sql, params));
  assert.equal((await run({}, 'overview', 0)).rows[0].total_leads, '12');
  const [lead] = (await run({}, 'leads', 0)).rows;
  assert.equal(lead.lead_code, 'L104');
  assert.equal(lead.phone, undefined);
  assert.equal(lead.email, undefined);
  assert.equal((await run({}, 'followups', 0)).rows[0].due_date, '2026-12-12');
  assert.equal((await run({}, 'ads', 0)).rows[0].cost_per_lead, '3.42');
  assert.equal((await run({}, 'tasks', 0)).rows[0].title, 'Review quote');
  const [chats] = (await run({}, 'chats', 0)).rows;
  assert.equal(chats.message_count, '1');
  assert.equal(chats.content, undefined);
  await assert.rejects(reader.query('SELECT phone FROM public.leads'), {code: '42501'});
  await assert.rejects(reader.query('SELECT content FROM public.chat_messages'), {code: '42501'});
  await assert.rejects(reader.query("INSERT INTO public.tasks (title) VALUES ('denied')"), {code: '25006'});
});
