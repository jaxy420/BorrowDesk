CREATE TABLE IF NOT EXISTS server_identity (
  id TINYINT UNSIGNED PRIMARY KEY,
  identity CHAR(36) NOT NULL
) ENGINE=InnoDB;
INSERT IGNORE INTO server_identity VALUES (1, UUID());

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS phone VARCHAR(24),
  ADD COLUMN IF NOT EXISTS share_phone BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE items
  ADD COLUMN IF NOT EXISTS brand VARCHAR(120),
  ADD COLUMN IF NOT EXISTS max_hours SMALLINT UNSIGNED,
  ADD COLUMN IF NOT EXISTS pickup_instructions VARCHAR(500),
  ADD COLUMN IF NOT EXISTS lending_restrictions VARCHAR(500),
  ADD COLUMN IF NOT EXISTS unavailable_reason VARCHAR(120);
ALTER TABLE borrowings
  ADD COLUMN IF NOT EXISTS borrower_message VARCHAR(500),
  ADD COLUMN IF NOT EXISTS approved_at DATETIME,
  ADD COLUMN IF NOT EXISTS return_requested_at DATETIME;

CREATE TABLE IF NOT EXISTS loan_events (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  borrowing_id INT UNSIGNED NOT NULL,
  actor_id INT UNSIGNED NOT NULL,
  event_type VARCHAR(32) NOT NULL,
  note VARCHAR(500),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (borrowing_id, id),
  FOREIGN KEY (borrowing_id) REFERENCES borrowings(id),
  FOREIGN KEY (actor_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS notifications (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  borrowing_id INT UNSIGNED NOT NULL,
  dedupe_key VARCHAR(100) NOT NULL,
  title VARCHAR(120) NOT NULL,
  message VARCHAR(500) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  read_at DATETIME,
  UNIQUE (user_id, dedupe_key),
  INDEX (user_id, read_at, id),
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (borrowing_id) REFERENCES borrowings(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS loan_proposals (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  borrowing_id INT UNSIGNED NOT NULL,
  proposer_id INT UNSIGNED NOT NULL,
  kind ENUM('extension','early_return','alternate_pickup') NOT NULL,
  proposed_start DATETIME,
  proposed_due DATETIME NOT NULL,
  previous_due DATETIME NOT NULL,
  reason VARCHAR(500) NOT NULL,
  status ENUM('pending','accepted','declined','closed') NOT NULL DEFAULT 'pending',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  decided_at DATETIME,
  INDEX (borrowing_id, status),
  FOREIGN KEY (borrowing_id) REFERENCES borrowings(id),
  FOREIGN KEY (proposer_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS loan_incidents (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  borrowing_id INT UNSIGNED NOT NULL,
  reporter_id INT UNSIGNED NOT NULL,
  kind ENUM('lost','damaged') NOT NULL,
  description VARCHAR(500) NOT NULL,
  photo_path VARCHAR(255),
  audio_path VARCHAR(255),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at DATETIME,
  resolution VARCHAR(500),
  INDEX (borrowing_id, resolved_at),
  FOREIGN KEY (borrowing_id) REFERENCES borrowings(id),
  FOREIGN KEY (reporter_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE notifications
  MODIFY COLUMN borrowing_id INT UNSIGNED NULL,
  ADD COLUMN IF NOT EXISTS group_id INT UNSIGNED NULL,
  ADD INDEX IF NOT EXISTS notifications_group (group_id);
