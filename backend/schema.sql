-- Select the empty borrowdesk database in phpMyAdmin before importing.
-- Requires MariaDB with InnoDB and enforced CHECK constraints.
CREATE TABLE users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(254) NOT NULL UNIQUE,
  display_name VARCHAR(100) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  profile_photo_path VARCHAR(255),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE groups (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  owner_id INT UNSIGNED NOT NULL,
  name VARCHAR(100) NOT NULL,
  description TEXT,
  invite_code_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (owner_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE group_members (
  group_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  joined_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  left_at DATETIME,
  PRIMARY KEY (group_id, user_id),
  FOREIGN KEY (group_id) REFERENCES groups(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  group_id INT UNSIGNED NOT NULL,
  owner_id INT UNSIGNED NOT NULL,
  name VARCHAR(120) NOT NULL,
  category VARCHAR(80) NOT NULL,
  description TEXT,
  photo_path VARCHAR(255),
  current_condition TEXT NOT NULL,
  qr_code VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  status ENUM('available','reserved','borrowed','unavailable') NOT NULL DEFAULT 'available',
  deleted_at DATETIME,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE (group_id, id),
  INDEX (group_id, deleted_at, status),
  FOREIGN KEY (group_id, owner_id) REFERENCES group_members(group_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE borrowings (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  group_id INT UNSIGNED NOT NULL,
  item_id INT UNSIGNED NOT NULL,
  borrower_id INT UNSIGNED NOT NULL,
  purpose TEXT NOT NULL,
  requested_start_at DATETIME NOT NULL,
  due_at DATETIME NOT NULL,
  status ENUM('pending','approved','rejected','cancelled','borrowed','return_requested','completed')
    NOT NULL DEFAULT 'pending',
  handed_over_at DATETIME,
  completed_at DATETIME,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  -- UNIQUE permits multiple NULLs, but only one reservation or live loan per item.
  active_item_id INT UNSIGNED GENERATED ALWAYS AS (
    CASE WHEN status IN ('approved','borrowed','return_requested') THEN item_id ELSE NULL END
  ) STORED,
  UNIQUE (active_item_id),
  INDEX (borrower_id, status, due_at),
  CONSTRAINT borrowing_dates CHECK (due_at > requested_start_at),
  FOREIGN KEY (group_id, item_id) REFERENCES items(group_id, id),
  FOREIGN KEY (group_id, borrower_id) REFERENCES group_members(group_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE condition_reports (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  borrowing_id INT UNSIGNED NOT NULL,
  author_id INT UNSIGNED NOT NULL,
  stage ENUM('handover','return') NOT NULL,
  description TEXT,
  photo_path VARCHAR(255),
  audio_path VARCHAR(255),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (borrowing_id, stage),
  CONSTRAINT report_has_content CHECK (
    (description IS NOT NULL AND CHAR_LENGTH(TRIM(description)) > 0) OR
    (photo_path IS NOT NULL AND CHAR_LENGTH(TRIM(photo_path)) > 0) OR
    (audio_path IS NOT NULL AND CHAR_LENGTH(TRIM(audio_path)) > 0)
  ),
  FOREIGN KEY (borrowing_id) REFERENCES borrowings(id),
  FOREIGN KEY (author_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
