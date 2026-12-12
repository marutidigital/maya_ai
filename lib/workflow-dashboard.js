import {createHash} from 'node:crypto';
import pg from 'pg';
import {MayaError} from './maya.js';

const readerRole = 'maya_dashboard_reader';
const pageSize = 25;
const pools = new Map();
const queries = Object.freeze({
  overview: `SELECT total_leads, hot_leads, warm_leads, cold_leads, bookings_confirmed,
    overdue_followups, due_today_followups, total_ad_spend, total_ad_leads, blended_cost_per_lead
    FROM public.dashboard_kpis LIMIT 2`,
  leads: `SELECT id, left(lead_code, 40) AS lead_code, left(name, 160) AS name, left(source, 80) AS source,
    left(destination, 160) AS destination, left(campaign, 160) AS campaign, left(status, 80) AS status,
    left(temperature, 40) AS temperature, left(priority, 40) AS priority
    FROM public.leads ORDER BY created_at DESC NULLS LAST, id DESC LIMIT $1 OFFSET $2`,
  followups: `SELECT id, left(lead_code, 40) AS lead_code, left(name, 160) AS name, due_date::text AS due_date,
    left(next_action, 300) AS next_action, left(live_status, 80) AS live_status, left(assigned_to, 120) AS assigned_to
    FROM public.follow_ups_live ORDER BY follow_ups_live.due_date ASC NULLS LAST, id ASC LIMIT $1 OFFSET $2`,
  ads: `SELECT left(platform, 80) AS platform, spend, clicks, leads, cost_per_lead
    FROM public.ads_summary ORDER BY ads_summary.platform LIMIT $1 OFFSET $2`,
  tasks: `SELECT id, left(title, 250) AS title, due_at, left(status, 80) AS status
    FROM public.tasks ORDER BY due_at ASC NULLS LAST, id ASC LIMIT $1 OFFSET $2`,
  chats: `SELECT CASE WHEN role IN ('user','assistant','system','tool') THEN role ELSE 'other' END AS message_role,
    count(*) AS message_count, max(created_at) AS last_message_at
    FROM public.chat_messages
    WHERE created_at >= CURRENT_TIMESTAMP - INTERVAL '30 days'
    GROUP BY 1 ORDER BY message_count DESC, message_role`
});

export function workflowConnection(workspaceId, config, env = process.env) {
  const {projectRef, host, password} = config || {};
  const ca = env.MAYA_SUPABASE_CA_PEM;
  if (typeof projectRef !== 'string' || !/^[a-z0-9]{20}$/.test(projectRef) ||
      typeof host !== 'string' || typeof password !== 'string' || !password ||
      typeof ca !== 'string' || !ca.includes('-----BEGIN CERTIFICATE-----')) return null;

  // Each source schema is project-wide. Reject duplicate project assignments, including different pooler hosts.
  const tenants = JSON.parse(env.TENANT_SECRETS_JSON || '{}');
  if (Object.entries(tenants).some(([id, value]) =>
    id !== workspaceId && value?.workflowDashboard?.projectRef === projectRef)) return null;

  const pooled = /^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/.test(host);
  if (!pooled && host !== `db.${projectRef}.supabase.co`) return null;
  return {projectRef, host, password, ca, user: pooled ? `${readerRole}.${projectRef}` : readerRole};
}

function poolFor(connection) {
  const {projectRef, host, user, password, ca} = connection;
  const fingerprint = createHash('sha256').update(JSON.stringify([host, user, password, ca])).digest('hex');
  const previous = pools.get(projectRef);
  if (previous?.fingerprint === fingerprint) return previous.pool;
  if (previous) void previous.pool.end().catch(() => {});
  const pool = new pg.Pool({
    host, user, password, database: 'postgres', port: 5432,
    ssl: {ca, rejectUnauthorized: true},
    max: 2, connectionTimeoutMillis: 3000, idleTimeoutMillis: 10000,
    query_timeout: 4000, allowExitOnIdle: true
  });
  pool.on('error', () => {}); // An idle connection failure is handled on the next authenticated read.
  pools.set(projectRef, {fingerprint, pool});
  return pool;
}

export async function readWorkflowRows(pool, statement, values) {
  const client = await pool.connect();
  let failure;
  try {
    await client.query('BEGIN READ ONLY');
    await client.query("SET LOCAL statement_timeout = '3s'; SET LOCAL search_path = pg_catalog");
    const result = await client.query(statement, values);
    await client.query('COMMIT');
    return result.rows;
  } catch (error) {
    failure = error;
    // Discard the session on failure, including when a client-side timeout leaves a statement in flight.
    throw error;
  } finally {
    client.release(failure);
  }
}

export function createWorkflowDashboard(query = (connection, statement, values) =>
  readWorkflowRows(poolFor(connection), statement, values)) {
  return async function workflowDashboard(connection, section, page) {
    if (typeof section !== 'string' || !Object.hasOwn(queries, section) ||
        !Number.isSafeInteger(page) || page < 0 || page > 100000) {
      throw new MayaError(400, 'Select a valid workflow dashboard page.');
    }
    const paged = section !== 'overview' && section !== 'chats';
    if (!paged && page !== 0) throw new MayaError(400, 'This dashboard section has one page.');

    let rows;
    try {
      rows = await query(connection, queries[section], paged ? [pageSize + 1, page * pageSize] : []);
    } catch {
      throw new MayaError(502, 'Workflow data is unavailable. Check the Supabase reader setup.');
    }
    if (section === 'overview' && rows.length > 1) {
      throw new MayaError(502, 'The dashboard KPI view must return a single summary row.');
    }
    return {rows: paged ? rows.slice(0, pageSize) : rows, hasMore: paged && rows.length > pageSize && page < 100000};
  };
}
