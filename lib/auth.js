import {createHash, randomBytes, scrypt, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';

const derive = promisify(scrypt);
const params = {N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024};
const format = 'scrypt-v1';
const hashPattern = /^scrypt-v1\$([0-9a-f]{32})\$([0-9a-f]{64})$/;
const dummyHash = format + '$' + '0'.repeat(32) + '$' + '0'.repeat(64);
const sessionSeconds = 30 * 24 * 60 * 60;
const digest = value => createHash('sha256').update(value).digest();
const secureSession = () => process.env.NODE_ENV === 'production';
const cookieName = () => secureSession() ? '__Host-maya_session' : 'maya_session';

export function sessionToken(headers) {
  if (headers.authorization) return headers.authorization.match(/^Bearer (\S+)$/)?.[1];
  const pattern = new RegExp('(?:^|;\\s*)' + cookieName() + '=([A-Za-z0-9_-]{43})(?:;|$)');
  return headers.cookie?.match(pattern)?.[1];
}

export function sessionCookie(token = '', seconds = 0) {
  const path = secureSession() ? '/' : '/api/jarvis';
  const secure = secureSession() ? '; Secure' : '';
  return `${cookieName()}=${token}; Path=${path}; Max-Age=${seconds}; HttpOnly; SameSite=Lax${secure}`;
}

export function accountEmail(value) {
  if (typeof value !== 'string' || value.length > 254) return null;
  const email = value.trim().toLowerCase();
  return /^[\x21-\x7e]+$/.test(email) && /^[^@]+@[^@]+\.[^@]+$/.test(email) ? email : null;
}

export async function passwordHash(password) {
  if (typeof password !== 'string' || [...password].length < 15 || password.length > 256) {
    throw new Error('Use a password of 15 to 256 characters.');
  }
  const salt = randomBytes(16);
  const key = await derive(password, salt, 32, params);
  return [format, salt.toString('hex'), key.toString('hex')].join('$');
}

async function verifyPassword(password, hash) {
  const [, salt, expected] = (hash || dummyHash).match(hashPattern) || dummyHash.match(hashPattern);
  const actual = await derive(password, Buffer.from(salt, 'hex'), 32, params);
  return timingSafeEqual(actual, Buffer.from(expected, 'hex')) && hashPattern.test(hash || '');
}

export function createAuth(database) {
  const globalKey = digest('maya-login');
  async function allowAttempt(email) {
    return database.transaction(async query => {
      const [clock] = await query('SELECT FLOOR(UNIX_TIMESTAMP() / 60) AS bucket');
      async function increment(key, limit) {
        const values = [key, clock.bucket];
        await query(`INSERT INTO login_windows (subject_hash, window_start, attempts)
          VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE attempts = LEAST(attempts + 1, ?)`,
        [...values, limit + 1]);
        const [row] = await query('SELECT attempts FROM login_windows WHERE subject_hash=? AND window_start=?', values);
        return row.attempts <= limit;
      }
      return await increment(globalKey, 60) && await increment(digest('account:' + email), 5);
    });
  }

  return {
    async login(email, password) {
      if (!await allowAttempt(email)) return {status: 'limited'};
      const [user] = await database.query('SELECT id, password_hash FROM users WHERE email=? AND disabled=FALSE', [email]);
      const matches = await verifyPassword(password, user?.password_hash);
      if (!matches || !user) return {status: 'invalid'};
      const token = randomBytes(32).toString('base64url');
      const result = await database.query(`INSERT INTO sessions (token_hash,user_id,expires_at)
        SELECT ?, id, TIMESTAMPADD(SECOND, ?, UTC_TIMESTAMP(3)) FROM users
        WHERE id=? AND password_hash=? AND disabled=FALSE`,
      [digest(token), sessionSeconds, user.id, user.password_hash]);
      if (!result.affectedRows) return {status: 'invalid'};
      return {status: 'ok', access_token: token, expires_in: sessionSeconds};
    },
    async verify(token) {
      if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
      const tokenHash = digest(token);
      const [row] = await database.query(`SELECT s.user_id AS id
        FROM sessions s JOIN users u ON u.id=s.user_id
        WHERE s.token_hash=? AND s.expires_at>UTC_TIMESTAMP(3) AND u.disabled=FALSE`, [tokenHash]);
      return row ? {id: row.id, tokenHash} : null;
    },
    async logout(token) {
      if (/^[A-Za-z0-9_-]{43}$/.test(token)) {
        await database.query('DELETE FROM sessions WHERE token_hash=?', [digest(token)]);
      }
    }
  };
}
