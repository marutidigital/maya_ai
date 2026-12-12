import mysql from 'mysql2/promise';

export function databaseSettings(env = process.env) {
  if (env.DB_USER && env.DB_NAME && env.DB_PASSWORD) {
    return {
      host: env.DB_HOST || '127.0.0.1', port: Number(env.DB_PORT || 3306),
      user: env.DB_USER, password: env.DB_PASSWORD, database: env.DB_NAME
    };
  }
  if (!env.DATABASE_URL) return null;
  const uri = new URL(env.DATABASE_URL);
  if (uri.protocol !== 'mysql:' || !uri.hostname || !uri.username || !uri.password ||
      !uri.pathname.slice(1) || uri.search || uri.hash) {
    throw new Error('Invalid MySQL database URL');
  }
  return {
    host: uri.hostname, port: Number(uri.port || 3306), user: decodeURIComponent(uri.username),
    password: decodeURIComponent(uri.password), database: decodeURIComponent(uri.pathname.slice(1))
  };
}

export function createDatabase(env = process.env) {
  let pool;
  function getPool() {
    if (!pool) {
      const settings = databaseSettings(env);
      if (!settings) throw new Error('MySQL is not configured');
      if (!Number.isInteger(settings.port) || settings.port < 1 || settings.port > 65535) {
        throw new Error('Invalid MySQL port');
      }
      pool = mysql.createPool({
        ...settings, ...(env.DB_TLS === 'true' ? {ssl: {rejectUnauthorized: true, verifyIdentity: true}} : {}),
        timezone: 'Z', charset: 'utf8mb4', connectionLimit: 5, maxIdle: 3,
        queueLimit: 20, connectTimeout: 5000, enableKeepAlive: true
      });
    }
    return pool;
  }

  async function query(sql, values = [], connection = getPool()) {
    const [result] = await connection.execute(sql, values);
    return result;
  }

  async function transaction(run) {
    const connection = await getPool().getConnection();
    try {
      // Quota checks must see reservations committed while waiting for the row lock.
      await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
      await connection.beginTransaction();
      const result = await run((sql, values) => query(sql, values, connection));
      await connection.commit();
      return result;
    } catch (error) {
      try {
        await connection.rollback();
      } catch {
        connection.destroy();
      }
      throw error;
    } finally {
      connection.release();
    }
  }

  return {
    configured: () => Boolean(databaseSettings(env)),
    query, transaction,
    async close() { if (pool) await pool.end(); }
  };
}
