-- Apply after migration 002. Safe to replay after a partial import.
CREATE TABLE IF NOT EXISTS skill_versions (
  skill_id VARCHAR(50) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  version VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  state ENUM('published','retired') NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (skill_id,version)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS workspace_skills (
  workspace_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  skill_id VARCHAR(50) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  enabled BOOLEAN NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (workspace_id,skill_id),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS skill_executions (
  workspace_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  member_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  skill_id VARCHAR(50) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  version VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  input_hash BINARY(32) NOT NULL,
  state ENUM('running','complete','failed') NOT NULL DEFAULT 'running',
  evaluation VARCHAR(40) CHARACTER SET ascii NULL,
  estimated_tokens INT UNSIGNED NOT NULL DEFAULT 0,
  reserved_cost_micros INT UNSIGNED NOT NULL DEFAULT 0,
  actual_tokens INT UNSIGNED NULL,
  estimated_cost_micros INT UNSIGNED NULL,
  cached_result JSON NULL,
  created_at DATETIME(3) NOT NULL,
  finished_at DATETIME(3) NULL,
  PRIMARY KEY (workspace_id,member_id,request_id),
  KEY skill_usage_window (workspace_id,created_at,skill_id),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (member_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS skill_feedback (
  workspace_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  member_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  rating ENUM('helpful','inaccurate','needs_context') NOT NULL,
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (workspace_id,member_id,request_id),
  FOREIGN KEY (workspace_id,member_id,request_id)
    REFERENCES skill_executions(workspace_id,member_id,request_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS skill_briefings (
  workspace_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  local_day CHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  timezone VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  summary JSON NOT NULL,
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (workspace_id,local_day,timezone),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS skill_briefing_schedule (
  workspace_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  next_run_at DATETIME(3) NOT NULL,
  failures TINYINT UNSIGNED NOT NULL DEFAULT 0,
  last_outcome ENUM('scheduled','ready','paused','retry','failed') NOT NULL DEFAULT 'scheduled',
  KEY skill_schedule_due (next_run_at,workspace_id),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
) ENGINE=InnoDB;

INSERT INTO skill_briefing_schedule (workspace_id,next_run_at)
  SELECT id,UTC_TIMESTAMP(3) FROM workspaces ON DUPLICATE KEY UPDATE workspace_id=VALUES(workspace_id);

ALTER TABLE provider_limits MODIFY operation ENUM('assistant','web_search','transcribe','speak','skill_read') NOT NULL;
ALTER TABLE provider_requests MODIFY operation ENUM('assistant','web_search','transcribe','speak','skill_read') NOT NULL;
INSERT INTO provider_limits (workspace_id,operation,daily_attempts,member_attempts_per_minute)
  SELECT id,'skill_read',30,3 FROM workspaces
  ON DUPLICATE KEY UPDATE daily_attempts=provider_limits.daily_attempts;

INSERT INTO maya_schema (version) VALUES (3) ON DUPLICATE KEY UPDATE version=3;
