-- Apply after database/schema.sql. Safe to replay after a partial import.
CREATE TABLE IF NOT EXISTS automation_controls (
  workspace_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  mode ENUM('observe','assisted') NOT NULL DEFAULT 'assisted',
  paused BOOLEAN NOT NULL DEFAULT FALSE,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO automation_controls (workspace_id)
  SELECT id FROM workspaces WHERE id NOT IN (SELECT workspace_id FROM automation_controls);

CREATE TABLE IF NOT EXISTS followup_proposals (
  workspace_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  request_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  lead_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  title VARCHAR(240) NOT NULL,
  due_at DATETIME(3) NOT NULL,
  payload_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  status ENUM('pending','needs_info','rejected','approved','cancelled') NOT NULL DEFAULT 'pending',
  proposed_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  approved_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  review_note VARCHAR(500) NULL,
  created_at DATETIME(3) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  PRIMARY KEY (workspace_id,id),
  UNIQUE KEY followup_request (workspace_id,request_id),
  KEY followup_recent (workspace_id,created_at,id),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE,
  FOREIGN KEY (proposed_by) REFERENCES users(id),
  FOREIGN KEY (approved_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS followup_jobs (
  workspace_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  proposal_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  approved_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  state ENUM('queued','leased','retry','completed','cancelled','dead') NOT NULL DEFAULT 'queued',
  available_at DATETIME(3) NOT NULL,
  lease_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  lease_until DATETIME(3) NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  task_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  result_code VARCHAR(40) CHARACTER SET ascii NULL,
  completed_at DATETIME(3) NULL,
  PRIMARY KEY (workspace_id,proposal_id),
  KEY followup_claim (state,available_at,lease_until),
  FOREIGN KEY (workspace_id,proposal_id) REFERENCES followup_proposals(workspace_id,id) ON DELETE CASCADE,
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS followup_audit (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  workspace_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  proposal_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  actor_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  event VARCHAR(40) CHARACTER SET ascii NOT NULL,
  payload_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  created_at DATETIME(3) NOT NULL,
  KEY followup_audit_workspace (workspace_id,id),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO maya_schema (version) VALUES (2) ON DUPLICATE KEY UPDATE version=2;
