USE borrowdesk;

ALTER TABLE items MODIFY qr_code VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL;
ALTER TABLE loan_events MODIFY actor_id INT UNSIGNED NULL,
  ADD COLUMN IF NOT EXISTS deadline_key VARCHAR(70) NULL,
  ADD UNIQUE INDEX IF NOT EXISTS loan_deadline_event (deadline_key);

CREATE TABLE IF NOT EXISTS loan_checkins (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  borrowing_id INT UNSIGNED NOT NULL,
  requester_id INT UNSIGNED NOT NULL,
  status ENUM('pending','responded','cancelled') NOT NULL DEFAULT 'pending',
  pending_loan INT UNSIGNED AS (IF(status = 'pending', borrowing_id, NULL)) PERSISTENT,
  sent_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  responded_at DATETIME NULL,
  condition_update ENUM('good','damaged','lost','ready','need_time') NULL,
  explanation VARCHAR(500) NULL,
  estimated_return DATETIME NULL,
  photo_path VARCHAR(255) NULL,
  audio_path VARCHAR(255) NULL,
  UNIQUE (pending_loan),
  INDEX (borrowing_id, id),
  FOREIGN KEY (borrowing_id) REFERENCES borrowings(id),
  FOREIGN KEY (requester_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
