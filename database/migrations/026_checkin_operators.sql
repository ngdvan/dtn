CREATE TABLE IF NOT EXISTS checkin_operators (
  event_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (event_id,user_id),
  INDEX operator_events (user_id,event_id),
  FOREIGN KEY (event_id) REFERENCES checkin_events(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
