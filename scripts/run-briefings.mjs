import {createDatabase} from '../lib/database.js';
import {runDueBriefings} from '../skills/briefing-worker.js';

const database = createDatabase();
try {
  if (!database.configured()) throw new Error('Database not configured');
  console.log(JSON.stringify(await runDueBriefings(database)));
} catch {
  console.error('MAYA briefing worker could not complete its scan.');
  process.exitCode = 1;
} finally {
  await database.close();
}
