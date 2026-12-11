import {briefingCounts} from './briefing-counts.js';
import {getSkill} from './registry.js';

const briefingHour = 6;

export function briefingClock(timezone, now) {
  const formatter = new Intl.DateTimeFormat('en-GB',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',
    hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const read = date => Object.fromEntries(formatter.formatToParts(date).filter(part => part.type !== 'literal')
    .map(part => [part.type,Number(part.value)]));
  const {year,month,day,hour} = read(now);
  function atSix(date) {
    const target = Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate(),briefingHour);
    let candidate = target;
    for (let attempts=0; attempts<4; attempts++) {
      const local = read(new Date(candidate));
      const delta = target-Date.UTC(local.year,local.month-1,local.day,local.hour,local.minute);
      if (delta === 0) return new Date(candidate);
      candidate += delta;
    }
    throw new Error('Local briefing time cannot be resolved.');
  }
  const date = new Date(Date.UTC(year,month-1,day));
  const tomorrow = new Date(Date.UTC(year,month-1,day+1));
  return {ready:hour >= briefingHour,day:date.toISOString().slice(0,10),next:atSix(hour >= briefingHour ? tomorrow : date)};
}

export async function runDueBriefings(database,now = new Date()) {
  const totals = {ready:0,scheduled:0,paused:0,retry:0,failed:0};
  const candidates = await database.query(`SELECT workspace_id FROM skill_briefing_schedule
    WHERE next_run_at<=? ORDER BY next_run_at,workspace_id LIMIT 25`,[now]);
  for (const {workspace_id:workspaceId} of candidates) {
    try {
      const status = await database.transaction(async query => {
        const [workspace] = await query('SELECT timezone,modules FROM workspaces WHERE id=? FOR UPDATE',[workspaceId]);
        if (!workspace) return null;
        const [schedule] = await query(`SELECT workspace_id FROM skill_briefing_schedule
          WHERE workspace_id=? AND next_run_at<=? FOR UPDATE`,[workspaceId,now]);
        if (!schedule) return null;
        const [owner] = await query(`SELECT m.user_id FROM memberships m JOIN users u ON u.id=m.user_id AND u.disabled=FALSE
          WHERE m.workspace_id=? AND m.role='owner' LIMIT 1`,[workspaceId]);
        const [control] = await query('SELECT paused FROM automation_controls WHERE workspace_id=?',[workspaceId]);
        const [setting] = await query("SELECT enabled FROM workspace_skills WHERE workspace_id=? AND skill_id='morning-briefing'",[workspaceId]);
        const [release] = await query("SELECT state FROM skill_versions WHERE skill_id='morning-briefing' AND version=?",
          [getSkill('morning-briefing').version]);
        const {ready,day,next} = briefingClock(workspace.timezone,now);
        let outcome = 'scheduled';
        if (!owner || !control || control.paused || (setting && !setting.enabled) || release?.state === 'retired') outcome = 'paused';
        else if (ready) {
          const keys = [workspaceId,day,workspace.timezone];
          const [cached] = await query('SELECT 1 AS present FROM skill_briefings WHERE workspace_id=? AND local_day=? AND timezone=?',keys);
          if (!cached) {
            const configured = typeof workspace.modules === 'string' ? JSON.parse(workspace.modules) : workspace.modules;
            const modules = configured.filter(module => ['crm','tasks','inbox'].includes(module)).sort();
            const counts = await briefingCounts(query,workspaceId,modules);
            await query(`INSERT INTO skill_briefings (workspace_id,local_day,timezone,summary,created_at)
              VALUES (?,?,?,?,UTC_TIMESTAMP(3))`,[...keys,JSON.stringify({modules,counts})]);
          }
          outcome = 'ready';
        }
        await query(`UPDATE skill_briefing_schedule SET next_run_at=?,failures=0,last_outcome=?
          WHERE workspace_id=?`,[next,outcome,workspaceId]);
        return outcome;
      });
      if (status) totals[status]++;
    } catch {
      const status = await database.transaction(async query => {
        const [row] = await query(`SELECT failures FROM skill_briefing_schedule
          WHERE workspace_id=? AND next_run_at<=? FOR UPDATE`,[workspaceId,now]);
        if (!row) return null;
        const attempts = row.failures+1;
        const outcome = attempts >= 3 ? 'failed' : 'retry';
        const delay = [60,300,86400][Math.min(attempts,3)-1];
        await query(`UPDATE skill_briefing_schedule SET next_run_at=TIMESTAMPADD(SECOND,?,?),
          failures=?,last_outcome=? WHERE workspace_id=?`,[delay,now,attempts >= 3 ? 0 : attempts,outcome,workspaceId]);
        return outcome;
      });
      if (status) totals[status]++;
    }
  }
  return totals;
}
