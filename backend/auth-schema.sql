CREATE TABLE IF NOT EXISTS sessions (
  token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  expires_at DATETIME NOT NULL,
  kind ENUM('regular', 'biometric') NOT NULL DEFAULT 'regular',
  INDEX (expires_at),
  FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS kind
  ENUM('regular', 'biometric') NOT NULL DEFAULT 'regular';
