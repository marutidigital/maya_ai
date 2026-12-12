import {randomUUID} from 'node:crypto';
import {createDatabase} from './database.js';
import {createAuth} from './auth.js';

const workspaceFields = 'w.id,w.name,w.industry,w.timezone,w.currency,w.assistant_name,w.modules';
const activeMembership = `
  JOIN users u ON u.id=m.user_id AND u.disabled=FALSE
  JOIN sessions s ON s.user_id=m.user_id AND s.token_hash=? AND s.expires_at>UTC_TIMESTAMP(3)`;
const team = "m.role IN ('owner','staff','viewer')";
const editor = "m.role IN ('owner','staff')";
const owner = "m.role='owner'";
const hasModule = name => `JSON_CONTAINS(w.modules, '"${name}"') = 1`;
const customerAssistant = `m.role='customer' AND ${hasModule('customer_voice')}`;
const operationAccess = {
  assistant: `(${editor} OR (${customerAssistant}))`,
  skill_read: editor,
  web_search: `(${editor} OR (${customerAssistant} AND ${hasModule('customer_search')})) AND ${hasModule('web_search')}`,
  transcribe: `(${editor} OR (${customerAssistant})) AND ${hasModule('voice')}`,
  speak: `(${team} OR (${customerAssistant})) AND ${hasModule('voice')}`
};

// All SQL identifiers and access predicates come from these server definitions.
const sections = {
  leads: {module: 'crm', full: 'r.id,r.name,r.channel,r.requirement,r.stage,r.score,r.created_at', context: 'r.stage,r.score'},
  messages: {module: 'inbox', full: 'r.id,r.channel,r.sender,r.body,r.direction,r.is_read AS `read`,r.created_at',
    context: 'r.direction,r.is_read AS `read`'},
  tasks: {module: 'tasks', full: 'r.id,r.title,r.due_at,r.done,r.created_at', context: 'r.done'}
};

const mutations = {
  task_create: {table: 'tasks', module: 'tasks', fields: ['title', 'due_at']},
  task_toggle: {table: 'tasks', module: 'tasks', column: 'done'},
  lead_create: {table: 'leads', module: 'crm', fields: ['name', 'channel', 'requirement']},
  lead_stage: {table: 'leads', module: 'crm', column: 'stage'},
  message_read: {table: 'messages', module: 'inbox', column: 'is_read'}
};

function membershipExists(access) {
  return `EXISTS (SELECT 1 FROM memberships m JOIN workspaces w ON w.id=m.workspace_id
    ${activeMembership}
    WHERE m.user_id=? AND m.workspace_id=r.workspace_id AND (${access}))`;
}

function unpack({role, modules, ...fields}) {
  return {role, workspaces: {...fields, modules: typeof modules === 'string' ? JSON.parse(modules) : modules}};
}

const featureAccess = module => `FROM memberships m JOIN workspaces w ON w.id=m.workspace_id
  ${activeMembership} WHERE m.user_id=? AND m.workspace_id=? AND ${editor} AND ${hasModule(module)}`;
const scopeArgs = scope => [scope.user.tokenHash, scope.user.id, scope.workspaceId];
const featureGuard = module => `EXISTS (SELECT 1 ${featureAccess(module)})`;

async function insertOrUpdate(database, insertSQL, insertArgs, updateSQL, updateArgs) {
  try {
    const result = await database.query(insertSQL, insertArgs);
    return result.affectedRows > 0;
  } catch (error) {
    if (error.code !== 'ER_DUP_ENTRY') throw error;
    const result = await database.query(updateSQL, updateArgs);
    return result.affectedRows > 0;
  }
}

function workspaceFeatures(database) {
  const data = featureAccess('maya_data');
  const google = featureAccess('email');
  return {
    async csv(scope, withContent = false, customer = false) {
      const access = customer ? `customer_visible=TRUE AND EXISTS (SELECT 1 FROM memberships m
        JOIN workspaces w ON w.id=m.workspace_id ${activeMembership}
        WHERE m.user_id=? AND m.workspace_id=? AND ${customerAssistant} AND ${hasModule('maya_data')})` :
        featureGuard('maya_data');
      const [file] = await database.query(`SELECT id,filename,row_count,updated_at,customer_visible${withContent ? ',content' : ''}
        FROM maya_csv WHERE workspace_id=? AND ${access}`, [scope.workspaceId, ...scopeArgs(scope)]);
      if (withContent && typeof file?.content === 'string') file.content = JSON.parse(file.content);
      return file || null;
    },
    async saveCSV(scope, id, filename, content, share) {
      const access = data + (share ? ' AND ' + owner : '');
      const fields = [id, filename, JSON.stringify(content), content.records.length, share];
      return insertOrUpdate(database, `INSERT INTO maya_csv (workspace_id,id,filename,content,row_count,customer_visible)
        SELECT m.workspace_id,?,?,?,?,? ${access}`, [...fields, ...scopeArgs(scope)],
      `UPDATE maya_csv SET id=?,filename=?,content=?,row_count=?,customer_visible=?
        WHERE workspace_id=? AND EXISTS (SELECT 1 ${access})`, [...fields, scope.workspaceId, ...scopeArgs(scope)]);
    },
    async removeCSV(scope, id) {
      const result = await database.query(`DELETE FROM maya_csv WHERE workspace_id=? AND id=? AND ${featureGuard('maya_data')}`,
        [scope.workspaceId, id, ...scopeArgs(scope)]);
      return result.affectedRows > 0;
    },
    async memory(scope) {
      const [row] = await database.query(`SELECT notes FROM maya_memory WHERE workspace_id=? AND user_id=?
        AND ${featureGuard('maya_data')}`, [scope.workspaceId, scope.user.id, ...scopeArgs(scope)]);
      return row?.notes || '';
    },
    async saveMemory(scope, notes, append = false) {
      return insertOrUpdate(database, `INSERT INTO maya_memory (workspace_id,user_id,notes)
        SELECT m.workspace_id,m.user_id,? ${data}`, [notes, ...scopeArgs(scope)],
      `UPDATE maya_memory SET notes=${append ? "CONCAT_WS(CHAR(10),NULLIF(notes,''),?)" : '?'}
        WHERE workspace_id=? AND user_id=? AND ${featureGuard('maya_data')}`,
      [notes, scope.workspaceId, scope.user.id, ...scopeArgs(scope)]);
    },
    async gmailConnection(scope) {
      const [row] = await database.query(`SELECT connection_id,account_email,sealed_token FROM maya_gmail
        WHERE workspace_id=? AND user_id=? AND connection_id IS NOT NULL AND ${featureGuard('email')}`,
      [scope.workspaceId, scope.user.id, ...scopeArgs(scope)]);
      return row || null;
    },
    async beginGmail(scope, hash) {
      return insertOrUpdate(database, `INSERT INTO maya_gmail (workspace_id,user_id,pending_hash,pending_expiry)
        SELECT m.workspace_id,m.user_id,?,UTC_TIMESTAMP(3) + INTERVAL 10 MINUTE ${google}`, [hash, ...scopeArgs(scope)],
      `UPDATE maya_gmail SET pending_hash=?,pending_expiry=UTC_TIMESTAMP(3) + INTERVAL 10 MINUTE
        WHERE workspace_id=? AND user_id=? AND ${featureGuard('email')}`, [hash, scope.workspaceId, scope.user.id, ...scopeArgs(scope)]);
    },
    async consumeGmail(scope, hash) {
      const result = await database.query(`UPDATE maya_gmail SET pending_expiry=NULL
        WHERE workspace_id=? AND user_id=? AND pending_hash=? AND pending_expiry>UTC_TIMESTAMP(3)
        AND ${featureGuard('email')}`, [scope.workspaceId, scope.user.id, hash, ...scopeArgs(scope)]);
      return result.affectedRows > 0;
    },
    async saveGmail(scope, hash, connectionId, email, token) {
      const result = await database.query(`UPDATE maya_gmail SET connection_id=?,account_email=?,sealed_token=?,pending_hash=NULL
        WHERE workspace_id=? AND user_id=? AND pending_hash=? AND pending_expiry IS NULL
        AND ${featureGuard('email')}`, [connectionId, email, token, scope.workspaceId, scope.user.id, hash, ...scopeArgs(scope)]);
      return result.affectedRows > 0;
    },
    async disconnectGmail(scope) {
      await database.query(`DELETE FROM maya_gmail WHERE workspace_id=? AND user_id=? AND ${featureGuard('email')}`,
        [scope.workspaceId, scope.user.id, ...scopeArgs(scope)]);
    },
    async claimTrash(scope, id, targetHash, connectionId) {
      try {
        const result = await database.query(`INSERT INTO maya_gmail_audit (id,workspace_id,user_id,target_hash)
          SELECT ?,m.workspace_id,m.user_id,? ${google} AND EXISTS
          (SELECT 1 FROM maya_gmail g WHERE g.workspace_id=m.workspace_id AND g.user_id=m.user_id AND g.connection_id=?)`,
        [id, targetHash, ...scopeArgs(scope), connectionId]);
        return result.affectedRows > 0;
      } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') return false;
        throw error;
      }
    },
    async finishTrash(scope, id, outcome) {
      await database.query(`UPDATE maya_gmail_audit SET outcome=? WHERE id=? AND workspace_id=? AND user_id=?
        AND ${featureGuard('email')}`, [outcome, id, scope.workspaceId, scope.user.id, ...scopeArgs(scope)]);
    }
  };
}

export function createStore(database = createDatabase()) {
  const auth = createAuth(database);
  function fetchSection(scope, key, limited) {
    const section = sections[key];
    const fields = section[limited ? 'context' : 'full'];
    return database.query(`SELECT ${fields} FROM ${key} r
      WHERE r.workspace_id=? AND ${membershipExists(team + ' AND ' + hasModule(section.module))}
      ORDER BY r.created_at DESC,r.id DESC LIMIT 200`,
    [scope.workspaceId, scope.user.tokenHash, scope.user.id]);
  }

  return {
    auth,
    ...workspaceFeatures(database),
    configured: database.configured,
    async ready() {
      const [schema] = await database.query('SELECT MAX(version) AS version FROM maya_schema');
      return [1,2,3,4].includes(schema.version);
    },
    async workspaces(user) {
      const rows = await database.query(`SELECT ${workspaceFields},m.role
        FROM memberships m JOIN workspaces w ON w.id=m.workspace_id ${activeMembership}
        WHERE m.user_id=? AND (${team} OR (${customerAssistant})) ORDER BY w.name,w.id`,
      [user.tokenHash, user.id]);
      return rows.map(unpack);
    },
    async workspace(scope) {
      const [row] = await database.query(`SELECT ${workspaceFields},m.role
        FROM memberships m JOIN workspaces w ON w.id=m.workspace_id ${activeMembership}
        WHERE m.user_id=? AND m.workspace_id=? AND (${team} OR (${customerAssistant}))`,
      [scope.user.tokenHash, scope.user.id, scope.workspaceId]);
      return row ? unpack(row) : null;
    },
    async workspaceData(scope, limited = false) {
      const [leads, messages, tasks] = await Promise.all(
        Object.keys(sections).map(key => fetchSection(scope, key, limited)));
      return {leads, messages, tasks};
    },
    async mutate(scope, operation, values) {
      const definition = Object.hasOwn(mutations, operation) && mutations[operation];
      if (!definition) throw new Error('Invalid workspace operation');
      const {table, module, fields, column} = definition;
      const access = `${editor} AND ${hasModule(module)}`;
      if (fields) {
        const id = randomUUID();
        const placeholders = fields.map(() => '?').join(',');
        const result = await database.query(`INSERT INTO ${table} (id,workspace_id,${fields.join(',')},created_at)
          SELECT ?,m.workspace_id,${placeholders},UTC_TIMESTAMP(3)
          FROM memberships m JOIN workspaces w ON w.id=m.workspace_id ${activeMembership}
          WHERE m.user_id=? AND m.workspace_id=? AND ${access}`,
        [id, ...fields.map(field => values[field]), scope.user.tokenHash, scope.user.id, scope.workspaceId]);
        return result.affectedRows ? {id} : null;
      }
      const result = await database.query(`UPDATE ${table} r SET r.${column}=?
        WHERE r.id=? AND r.workspace_id=? AND ${membershipExists(access)}`,
      [values.value, values.id, scope.workspaceId, scope.user.tokenHash, scope.user.id]);
      return result.affectedRows ? {id: values.id} : null;
    },
    async ingestBridge({workspaceId, externalId, channel, sender, body}) {
      try {
        const result = await database.query(`INSERT INTO messages
          (id,workspace_id,channel,external_id,sender,body,direction,created_at)
          SELECT ?,w.id,?,?,?,?,'in',UTC_TIMESTAMP(3) FROM workspaces w
          WHERE w.id=? AND ${hasModule('inbox')}`,
        [randomUUID(), channel, Buffer.from(externalId), sender, body, workspaceId]);
        return {allowed: result.affectedRows > 0, inserted: result.affectedRows > 0};
      } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') return {allowed: true, inserted: false};
        throw error;
      }
    },
    async reserve(scope, operation) {
      if (!Object.hasOwn(operationAccess, operation)) return {status: 'denied'};
      return database.transaction(async query => {
        const access = membershipExists(operationAccess[operation]);
        const args = [scope.workspaceId, operation, scope.user.tokenHash, scope.user.id];
        // The same workspace and operation serialize on one InnoDB quota row.
        const [quota] = await query(`SELECT r.daily_attempts,r.member_attempts_per_minute
          FROM provider_limits r WHERE r.workspace_id=? AND r.operation=? AND ${access} FOR UPDATE`, args);
        const [membership] = await query(`SELECT 1 AS allowed FROM memberships m JOIN workspaces w ON w.id=m.workspace_id
          ${activeMembership} WHERE m.user_id=? AND m.workspace_id=? AND (${operationAccess[operation]})`,
        [scope.user.tokenHash, scope.user.id, scope.workspaceId]);
        if (!membership) return {status: 'denied'};
        if (!quota?.daily_attempts) return {status: 'unconfigured'};
        const [counts] = await query(`SELECT COUNT(CASE WHEN started_at >= UTC_DATE() THEN 1 END) AS today,
          COUNT(CASE WHEN member_id=? AND started_at>UTC_TIMESTAMP(3) - INTERVAL 1 MINUTE THEN 1 END) AS recent
          FROM provider_requests WHERE workspace_id=? AND operation=?
          AND started_at >= LEAST(UTC_DATE(), UTC_TIMESTAMP(3) - INTERVAL 1 MINUTE)`,
        [scope.user.id, scope.workspaceId, operation]);
        if (counts.today >= quota.daily_attempts || counts.recent >= quota.member_attempts_per_minute) {
          return {status: 'limited'};
        }
        const id = randomUUID();
        await query(`INSERT INTO provider_requests (id,workspace_id,member_id,operation,started_at)
          VALUES (?,?,?,?,UTC_TIMESTAMP(3))`, [id, scope.workspaceId, scope.user.id, operation]);
        return {status: 'reserved', id};
      });
    },
    finish(scope, id, outcome, units) {
      return database.query(`UPDATE provider_requests SET outcome=?,units=?
        WHERE id=? AND workspace_id=? AND member_id=? AND outcome='reserved'`,
      [outcome, units, id, scope.workspaceId, scope.user.id]);
    },
    usage(scope) {
      return database.query(`SELECT r.operation,r.daily_attempts AS daily_limit,COUNT(p.id) AS attempts,
        COUNT(CASE WHEN p.outcome='succeeded' THEN 1 END) AS succeeded,COALESCE(SUM(p.units),0) AS units
        FROM provider_limits r LEFT JOIN provider_requests p ON p.workspace_id=r.workspace_id
        AND p.operation=r.operation AND p.started_at>=UTC_DATE()
        WHERE r.workspace_id=? AND ${membershipExists(owner)}
        GROUP BY r.operation,r.daily_attempts ORDER BY r.operation`,
      [scope.workspaceId, scope.user.tokenHash, scope.user.id]);
    }
  };
}
