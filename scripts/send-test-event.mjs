// A signed event contract example, not a production B4U adapter. Uses synthetic content only.
import {createHmac,randomUUID} from 'node:crypto';
const {JARVIS_URL,WORKSPACE_ID,BRIDGE_SECRET}=process.env;
if(!JARVIS_URL||!WORKSPACE_ID||!BRIDGE_SECRET)throw Error('Set JARVIS_URL, WORKSPACE_ID and BRIDGE_SECRET locally.');
const payload=JSON.stringify({workspace_id:WORKSPACE_ID,external_id:'test-'+randomUUID(),channel:'WhatsApp',sender:'Synthetic test user',body:'Hello, this is a signed integration test.'});
const ts=String(Math.floor(Date.now()/1000)),sig='sha256='+createHmac('sha256',BRIDGE_SECRET).update(`${ts}.${payload}`).digest('hex');
const r=await fetch(new URL('/api/jarvis',JARVIS_URL),{method:'POST',headers:{'Content-Type':'application/json','x-bridge-timestamp':ts,'x-bridge-signature':sig},body:JSON.stringify({action:'bridge_ingest',payload})});console.log(r.status,await r.text());if(!r.ok)process.exitCode=1;
