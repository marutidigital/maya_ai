import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {tmpdir} from 'node:os';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

test('standalone production server serves MAYA and its API outside the project directory', async t => {
  const executable = fileURLToPath(new URL('../server.mjs', import.meta.url));
  const child = spawn(process.execPath, [executable], {
    cwd: tmpdir(), stdio: ['ignore', 'pipe', 'inherit'],
    env: {...process.env, PORT: '0', NODE_ENV: 'production', MAYA_LISTEN_HOST: '127.0.0.1',
      DATABASE_URL: '', DB_USER: '', DB_NAME: '', DB_PASSWORD: '', SUPABASE_URL: '', SUPABASE_PUBLISHABLE_KEY: ''}
  });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      const done = once(child, 'exit');
      child.kill();
      await done;
    }
  });
  const [announcement] = await once(child.stdout, 'data', {signal: AbortSignal.timeout(5000)});
  const port = announcement.toString().match(/port (\d+)/)?.[1];
  assert.ok(port);
  const origin = 'http://127.0.0.1:' + port;
  const page = await fetch(origin);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<title>B4U MAYA/);
  assert.match(page.headers.get('content-security-policy'), /media-src 'self' blob:/);
  assert.match(page.headers.get('permissions-policy'), /microphone=\(self\)/);
  const api = await fetch(origin + '/api/jarvis', {
    method: 'POST', body: JSON.stringify({action: 'health'}), headers: {'Content-Type': 'application/json'}
  });
  assert.deepEqual(await api.json(), {ok: true, liveConfigured: false});
  assert.equal(api.headers.get('cache-control'), 'no-store');
  const callback = await fetch(origin + '/api/plivo', {method: 'POST', body: ''});
  assert.equal(callback.status, 503);
  assert.equal(await callback.text(), 'Plivo webhook not configured.');
  assert.equal((await fetch(origin + '/.env.example')).status, 404);
  assert.equal((await fetch(origin + '/database/schema.sql')).status, 404);
});
