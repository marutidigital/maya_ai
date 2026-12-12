import {createDatabase} from '../lib/database.js';
import {runDueFollowups} from '../lib/followup-worker.js';

try {
  process.loadEnvFile('.env.local');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const database = createDatabase();
try {
  console.log(JSON.stringify(await runDueFollowups(database)));
} catch (error) {
  const code = error.code || '';
  console.error('Follow-up worker failed', /^[A-Z][A-Z0-9_]+$/.test(code) ? code : '');
  process.exitCode = 1;
} finally {
  await database.close();
}
