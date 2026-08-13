-- Banco de dados de "Cartas entre nós"
-- Use este arquivo somente se a criação automática das tabelas não funcionar.

CREATE TABLE IF NOT EXISTS cen_profiles (
  id VARCHAR(20) NOT NULL PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cen_letters (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  author_id VARCHAR(20) NOT NULL,
  recipient_id VARCHAR(20) NOT NULL,
  parent_id BIGINT UNSIGNED NULL,
  subject VARCHAR(120) NOT NULL,
  body MEDIUMTEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  read_at DATETIME NULL,
  INDEX idx_letters_author (author_id, created_at),
  INDEX idx_letters_recipient (recipient_id, created_at),
  INDEX idx_letters_parent (parent_id),
  CONSTRAINT fk_letters_author FOREIGN KEY (author_id) REFERENCES cen_profiles(id),
  CONSTRAINT fk_letters_recipient FOREIGN KEY (recipient_id) REFERENCES cen_profiles(id),
  CONSTRAINT fk_letters_parent FOREIGN KEY (parent_id) REFERENCES cen_letters(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cen_letter_states (
  letter_id BIGINT UNSIGNED NOT NULL,
  profile_id VARCHAR(20) NOT NULL,
  is_archived TINYINT(1) NOT NULL DEFAULT 0,
  is_favorite TINYINT(1) NOT NULL DEFAULT 0,
  is_deleted TINYINT(1) NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (letter_id, profile_id),
  CONSTRAINT fk_states_letter FOREIGN KEY (letter_id) REFERENCES cen_letters(id) ON DELETE CASCADE,
  CONSTRAINT fk_states_profile FOREIGN KEY (profile_id) REFERENCES cen_profiles(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Os perfis e as senhas são inseridos com hash automaticamente por api.php.
