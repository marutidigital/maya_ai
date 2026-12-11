import {createHmac,timingSafeEqual} from 'node:crypto';
export const CHANNELS=['WhatsApp','Facebook','Instagram','Email','Phone','Website'];
export const STAGES=['New','Qualified','Quoted','Won','Lost'];
export const MODULES=['inbox','crm','tasks','ads','voice','email','calendar','calls','payments','content'];
export const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export function clean(v,max=4000){if(typeof v!=='string'||!v.trim()||v.length>max)throw new Error('Invalid text');return v.trim();}
export function credentials(id,env=process.env){const all=JSON.parse(env.TENANT_SECRETS_JSON||'{}');const entry=all&&Object.hasOwn(all,id)?all[id]:null;return entry&&typeof entry==='object'&&!Array.isArray(entry)?entry:{};}
export function signatureOK(raw,ts,sig,secret,now=Date.now()){if(!secret||!/^\d{10}$/.test(ts||'')||Math.abs(now/1000-Number(ts))>300||!/^sha256=[a-f0-9]{64}$/.test(sig||''))return false;return timingSafeEqual(Buffer.from(sig.slice(7),'hex'),createHmac('sha256',secret).update(`${ts}.${raw}`).digest());}
export function summarize(data){const leads=data.leads||[],tasks=data.tasks||[],messages=data.messages||[];return {total:leads.length,hot:leads.filter(x=>x.score>=75&&!['Won','Lost'].includes(x.stage)).length,unread:messages.filter(x=>!x.read&&x.direction==='in').length,tasks:tasks.filter(x=>!x.done).length,won:leads.filter(x=>x.stage==='Won').length};}
export function csvEscape(v){let s=String(v??'');if(/^[\s\u0000-\u001f]*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
export function makeCSV(rows){const cols=['name','channel','stage','score','requirement'];return [cols.join(','),...rows.map(r=>cols.map(k=>csvEscape(r[k])).join(','))].join('\r\n');}
export function safeContext(data) {
  const {name, industry, timezone} = data.workspace;
  return {
    workspace: {name, industry, timezone},
    recentMetrics: summarize(data),
    leadStages: Object.fromEntries(STAGES.map(stage => [stage,
      data.leads.filter(lead => lead.stage === stage).length])),
    maxRowsPerSection: 200
  };
}

export async function jsonFetch(url, options = {}) {
  const r = await fetch(url, {...options, redirect: 'error', signal: AbortSignal.timeout(18000)});
  if (!r.ok) throw new Error(`Provider request failed (${r.status})`);
  return r.json();
}
