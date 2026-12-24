SET NAMES utf8mb4;
SET time_zone = '+07:00';

CREATE TABLE IF NOT EXISTS teams (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  description VARCHAR(255),
  color CHAR(7) NOT NULL DEFAULT '#315C4C',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('admin','leader','vice_leader','member') NOT NULL DEFAULT 'member',
  phone VARCHAR(30),
  class_number VARCHAR(100),
  faculty_notice_acknowledged_at DATETIME,
  avatar_color CHAR(7) NOT NULL DEFAULT '#315C4C',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS user_roles (
  user_id INT UNSIGNED NOT NULL,
  role VARCHAR(50) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id,role),
  INDEX user_roles_role (role,user_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS user_teams (
  user_id INT UNSIGNED NOT NULL,
  team_id INT UNSIGNED NOT NULL,
  is_lead BOOLEAN NOT NULL DEFAULT FALSE,
  is_vice_lead BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (user_id, team_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS activities (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(180) NOT NULL,
  description TEXT NOT NULL,
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  public_image_url VARCHAR(1000),
  proposal_document_url VARCHAR(1000),
  type ENUM('event','assigned') NOT NULL,
  status ENUM('proposed','approved','active','completed','cancelled') NOT NULL DEFAULT 'proposed',
  priority ENUM('low','medium','high','urgent') NOT NULL DEFAULT 'medium',
  team_id INT UNSIGNED NOT NULL,
  creator_id INT UNSIGNED NOT NULL,
  requested_by VARCHAR(160),
  location VARCHAR(180),
  start_date DATE,
  deadline DATE NOT NULL,
  result_summary TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FULLTEXT KEY activity_search (title, description, result_summary),
  INDEX activities_public (is_public, created_at),
  FOREIGN KEY (team_id) REFERENCES teams(id),
  FOREIGN KEY (creator_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS activity_teams (
  activity_id INT UNSIGNED NOT NULL,
  team_id INT UNSIGNED NOT NULL,
  role ENUM('primary','supporting') NOT NULL DEFAULT 'supporting',
  responsibility VARCHAR(255),
  contact_user_id INT UNSIGNED,
  PRIMARY KEY (activity_id, team_id),
  FOREIGN KEY (activity_id) REFERENCES activities(id) ON DELETE CASCADE,
  FOREIGN KEY (team_id) REFERENCES teams(id),
  FOREIGN KEY (contact_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS tasks (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  activity_id INT UNSIGNED NOT NULL,
  title VARCHAR(180) NOT NULL,
  description TEXT,
  stage ENUM('before','during','after','general') NOT NULL DEFAULT 'general',
  status ENUM('open','in_progress','review','done') NOT NULL DEFAULT 'open',
  priority ENUM('low','medium','high','urgent') NOT NULL DEFAULT 'medium',
  team_id INT UNSIGNED NOT NULL,
  assignee_id INT UNSIGNED,
  assigned_by INT UNSIGNED,
  self_reported_by INT UNSIGNED,
  start_date DATE,
  deadline DATE NOT NULL,
  deliverable VARCHAR(255),
  completed_at DATETIME,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (activity_id) REFERENCES activities(id) ON DELETE CASCADE,
  FOREIGN KEY (team_id) REFERENCES teams(id),
  FOREIGN KEY (assignee_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (assigned_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (self_reported_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS task_assignees (
  task_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (task_id, user_id),
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS task_attachments (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  task_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  kind ENUM('clarification','evidence','issue','deliverable','description') NOT NULL DEFAULT 'clarification',
  label VARCHAR(180) NOT NULL,
  link_url VARCHAR(1000),
  stored_name VARCHAR(255),
  original_name VARCHAR(255),
  mime_type VARCHAR(120),
  size_bytes BIGINT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS activity_description_attachments (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  activity_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  stored_name VARCHAR(255) NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(120),
  size_bytes BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX activity_description_attachments_activity (activity_id),
  FOREIGN KEY (activity_id) REFERENCES activities(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS participants (
  activity_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  state ENUM('volunteered','confirmed','declined') NOT NULL DEFAULT 'volunteered',
  responsibility VARCHAR(255),
  joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (activity_id, user_id),
  FOREIGN KEY (activity_id) REFERENCES activities(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS updates (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  activity_id INT UNSIGNED NOT NULL,
  task_id INT UNSIGNED,
  user_id INT UNSIGNED NOT NULL,
  tagged_user_id INT UNSIGNED,
  body TEXT NOT NULL,
  kind ENUM('comment','progress','evidence','issue') NOT NULL DEFAULT 'comment',
  attachment_url VARCHAR(500),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (activity_id) REFERENCES activities(id) ON DELETE CASCADE,
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (tagged_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS update_tagged_users (
  update_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (update_id, user_id),
  INDEX update_tagged_users_user (user_id),
  FOREIGN KEY (update_id) REFERENCES updates(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS documents (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  link_url VARCHAR(1000) NOT NULL,
  description TEXT NOT NULL,
  applicable_year SMALLINT UNSIGNED NOT NULL,
  issuing_team_id INT UNSIGNED NOT NULL,
  visibility ENUM('all_teams','issuing_team') NOT NULL DEFAULT 'issuing_team',
  created_by INT UNSIGNED NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX documents_year (applicable_year),
  INDEX documents_team (issuing_team_id),
  FOREIGN KEY (issuing_team_id) REFERENCES teams(id),
  FOREIGN KEY (created_by) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS notifications (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  activity_id INT UNSIGNED,
  task_id INT UNSIGNED,
  kind VARCHAR(50) NOT NULL,
  title VARCHAR(180) NOT NULL,
  body VARCHAR(500) NOT NULL,
  url VARCHAR(500),
  source_key VARCHAR(190) NOT NULL,
  email_status ENUM('pending','success','failed') NULL,
  push_status ENUM('pending','success','failed') NULL,
  seen_at TIMESTAMP NULL,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY notifications_user_source (user_id, source_key),
  INDEX notifications_inbox (user_id, seen_at, created_at),
  INDEX notifications_expiry (expires_at),
  INDEX notifications_activity (activity_id),
  INDEX notifications_task (task_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (activity_id) REFERENCES activities(id) ON DELETE CASCADE,
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS yearbook_terms (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  start_year SMALLINT UNSIGNED NOT NULL,
  end_year SMALLINT UNSIGNED NOT NULL,
  title VARCHAR(180) NOT NULL,
  introduction TEXT,
  cover_stored_name VARCHAR(255),
  sort_order INT NOT NULL DEFAULT 0,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by INT UNSIGNED,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY yearbook_term_years (start_year,end_year),
  FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS yearbook_groups (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  term_id INT UNSIGNED NOT NULL,
  school_year SMALLINT UNSIGNED,
  organization ENUM('youth_union','student_association') NOT NULL DEFAULT 'youth_union',
  name VARCHAR(180) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX yearbook_groups_term (term_id,sort_order),
  FOREIGN KEY (term_id) REFERENCES yearbook_terms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS yearbook_people (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  term_id INT UNSIGNED NOT NULL,
  school_year SMALLINT UNSIGNED,
  group_id INT UNSIGNED,
  role ENUM('secretary','deputy_secretary','committee_member','student_association_president','group_member','group_chair','group_deputy_chair','group_committee_member') NOT NULL,
  secondary_role ENUM('secretary','deputy_secretary','committee_member','student_association_president'),
  name VARCHAR(180) NOT NULL,
  academic_title VARCHAR(180),
  biography TEXT,
  portrait_stored_name VARCHAR(255),
  portrait_original_name VARCHAR(255),
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX yearbook_people_term (term_id,role,sort_order),
  INDEX yearbook_people_group (group_id,sort_order),
  FOREIGN KEY (term_id) REFERENCES yearbook_terms(id) ON DELETE CASCADE,
  FOREIGN KEY (group_id) REFERENCES yearbook_groups(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS yearbook_audit_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED,
  user_email VARCHAR(190) NOT NULL,
  action VARCHAR(50) NOT NULL,
  target_type VARCHAR(50) NOT NULL,
  target_id INT UNSIGNED,
  before_data JSON,
  after_data JSON,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX yearbook_audit_created (created_at),
  INDEX yearbook_audit_target (target_type,target_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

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
  legacy_direction ENUM('in','out') NULL DEFAULT NULL,
  checked_in_by INT UNSIGNED,
  INDEX attendance_history (event_id,student_id,id),
  FOREIGN KEY (event_id) REFERENCES checkin_events(id),
  FOREIGN KEY (checked_in_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS checkin_operators (
  event_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (event_id,user_id),
  INDEX operator_events (user_id,event_id),
  FOREIGN KEY (event_id) REFERENCES checkin_events(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
