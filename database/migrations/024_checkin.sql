CREATE TABLE IF NOT EXISTS checkin_events (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  location VARCHAR(255),
  event_at DATETIME NOT NULL,
  capacity INT UNSIGNED,
  notes TEXT,
  status ENUM('active','stopped') NOT NULL DEFAULT 'active',
  created_by INT UNSIGNED,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS checkin_participants (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_id INT UNSIGNED NOT NULL,
  student_id VARCHAR(9) NOT NULL,
  recorded_at DATETIME NOT NULL,
  method ENUM('qr','manual') NOT NULL,
  direction ENUM('in','out') NOT NULL,
  checked_in_by INT UNSIGNED,
  INDEX attendance_history (event_id,student_id,id),
  FOREIGN KEY (event_id) REFERENCES checkin_events(id),
  FOREIGN KEY (checked_in_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
