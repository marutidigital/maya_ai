import {randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {parseArgs} from 'node:util';
import {accountEmail, passwordHash} from '../lib/auth.js';
import {clean, MODULES, uuid} from '../lib/core.js';

const statement = value => `CONVERT(X'${Buffer.from(value, 'utf8').toString('hex')}' USING utf8mb4)`;
const roles = ['owner', 'staff', 'viewer', 'customer'];

async function readPassword() {
  if (process.stdin.isTTY) throw new Error('Provide the password through standard input using a hidden prompt.');
  let input = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) {
    input += chunk;
    if (input.length > 258) throw new Error('Password is too long.');
  }
  return input.replace(/\r?\n$/, '');
}

try {
  const {values, positionals} = parseArgs({
    allowPositionals: true,
    options: {
      output: {type: 'string'}, email: {type: 'string'}, workspace: {type: 'string'},
      name: {type: 'string'}, role: {type: 'string'}, timezone: {type: 'string'},
      currency: {type: 'string'}, industry: {type: 'string'}, modules: {type: 'string'}
    }
  });
  const [action] = positionals;
  const email = accountEmail(values.email);
  if (!['workspace', 'member', 'reset-password'].includes(action) ||
      positionals.length !== 1 || !email || !values.output) {
    throw new Error('Choose workspace, member, or reset-password and provide --email and --output.');
  }
  if (action !== 'member' && values.workspace) throw new Error('--workspace is only used to add a member.');
  const workspace = values.workspace ? values.workspace.toLowerCase() : randomUUID();
  if ((action === 'member' && !values.workspace) || !uuid(workspace)) {
    throw new Error('Provide a valid --workspace UUID for an existing workspace.');
  }
  const role = action === 'workspace' ? 'owner' : (values.role || 'customer');
  if (!roles.includes(role)) throw new Error('Choose owner, staff, viewer, or customer.');
  const name = action === 'workspace' ? clean(values.name, 150) : '';
  const timezone = clean(values.timezone || 'America/Toronto', 80);
  new Intl.DateTimeFormat('en', {timeZone: timezone});
  const currency = (values.currency || 'CAD').toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error('Provide a three-letter currency.');
  const industry = clean(values.industry || 'general', 80);
  const modules = [...new Set((values.modules || 'inbox,crm,tasks,voice,web_search,maya_data').split(','))];
  if (modules.some(module => !MODULES.includes(module))) throw new Error('Unknown workspace module.');

  const hash = await passwordHash(await readPassword());
  const user = randomUUID();
  const sql = ['START TRANSACTION;'];
  if (action === 'reset-password') {
    sql.push(`UPDATE users SET password_hash=${statement(hash)} WHERE email=${statement(email)};`,
      `DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE email=${statement(email)});`);
  } else {
    if (action === 'workspace') {
      sql.push(`INSERT INTO workspaces (id,name,industry,timezone,currency,modules,created_at)
        VALUES (${[workspace, name, industry, timezone, currency, JSON.stringify(modules)]
          .map(statement).join(',')},UTC_TIMESTAMP(3));`);
    }
    sql.push(`INSERT INTO users (id,email,password_hash,created_at)
      VALUES (${[user, email, hash].map(statement).join(',')},UTC_TIMESTAMP(3));`,
    `INSERT INTO memberships (workspace_id,user_id,role) VALUES (${[workspace, user, role].map(statement).join(',')});`);
    if (action === 'workspace') {
      // Conservative starter attempt limits. Owners can review usage in MAYA.
      sql.push(`INSERT INTO provider_limits (workspace_id,operation,daily_attempts,member_attempts_per_minute)
        VALUES (${statement(workspace)},'assistant',100,5),
          (${statement(workspace)},'web_search',25,3),
          (${statement(workspace)},'transcribe',100,5),
          (${statement(workspace)},'speak',100,5),
          (${statement(workspace)},'skill_read',30,3);`);
    }
  }
  if (action === 'workspace') {
    sql.push(`INSERT INTO automation_controls (workspace_id) VALUES (${statement(workspace)});`);
    sql.push(`INSERT INTO skill_briefing_schedule (workspace_id,next_run_at)
      VALUES (${statement(workspace)},UTC_TIMESTAMP(3));`);
  }
  sql.push('COMMIT;');
  await writeFile(values.output, sql.join('\n') + '\n', {flag: 'wx', mode: 0o600});
  console.log(action === 'reset-password' ? 'Password reset SQL prepared.' : 'Workspace ID: ' + workspace);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
