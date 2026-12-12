-- Initial schema for a new dedicated MAYA MariaDB/MySQL database.
-- Run as the database operator. The web server does not run migrations.
CREATE TABLE IF NOT EXISTS users (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  email VARCHAR(254) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  password_hash VARCHAR(160) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  disabled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS workspaces (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  industry VARCHAR(80) NOT NULL DEFAULT 'general',
  timezone VARCHAR(80) NOT NULL DEFAULT 'America/Toronto',
  currency CHAR(3) NOT NULL DEFAULT 'CAD',
  assistant_name VARCHAR(80) NOT NULL DEFAULT 'MAYA',
  modules JSON NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CHECK (JSON_TYPE(modules) = 'ARRAY')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS memberships (
  workspace_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  role ENUM('owner','staff','viewer','customer') NOT NULL,
  PRIMARY KEY (workspace_id, user_id),
  KEY memberships_user (user_id, workspace_id),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash BINARY(32) PRIMARY KEY,
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  KEY sessions_expiration (expires_at),
  KEY sessions_user (user_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS login_windows (
  subject_hash BINARY(32) NOT NULL,
  window_start BIGINT UNSIGNED NOT NULL,
  attempts SMALLINT UNSIGNED NOT NULL,
  PRIMARY KEY (subject_hash, window_start),
  KEY login_windows_start (window_start)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS leads (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  workspace_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  name VARCHAR(150) NOT NULL,
  channel ENUM('WhatsApp','Facebook','Instagram','Email','Phone','Website') NOT NULL,
  requirement TEXT NOT NULL,
  stage ENUM('New','Qualified','Quoted','Won','Lost') NOT NULL DEFAULT 'New',
  score TINYINT UNSIGNED NOT NULL DEFAULT 0 CHECK (score <= 100),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY leads_workspace_created (workspace_id, created_at, id),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS messages (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  workspace_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  channel ENUM('WhatsApp','Facebook','Instagram','Email','Phone','Website') NOT NULL,
  external_id VARBINARY(800) NOT NULL,
  sender VARCHAR(200) NOT NULL,
  body TEXT NOT NULL,
  direction ENUM('in','out') NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY messages_external_id (workspace_id, channel, external_id),
  KEY messages_workspace_created (workspace_id, created_at, id),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tasks (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  workspace_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  title VARCHAR(250) NOT NULL,
  due_at DATETIME(3) NULL,
  done BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY tasks_workspace_created (workspace_id, created_at, id),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS provider_limits (
  workspace_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  operation ENUM('assistant','web_search','transcribe','speak') NOT NULL,
  daily_attempts SMALLINT UNSIGNED NOT NULL CHECK (daily_attempts <= 10000),
  member_attempts_per_minute TINYINT UNSIGNED NOT NULL CHECK (member_attempts_per_minute BETWEEN 1 AND 60),
  PRIMARY KEY (workspace_id, operation),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS provider_requests (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  workspace_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  member_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  operation ENUM('assistant','web_search','transcribe','speak') NOT NULL,
  started_at DATETIME(3) NOT NULL,
  outcome ENUM('reserved','succeeded','failed') NOT NULL DEFAULT 'reserved',
  units BIGINT UNSIGNED NOT NULL DEFAULT 0,
  KEY requests_workspace_time (workspace_id, operation, started_at),
  KEY requests_member_time (workspace_id, operation, member_id, started_at),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (member_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS maya_schema (
  version INT UNSIGNED PRIMARY KEY
) ENGINE=InnoDB;
INSERT INTO maya_schema(version) VALUES (1) ON DUPLICATE KEY UPDATE version=1;
