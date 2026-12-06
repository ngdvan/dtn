ALTER TABLE yearbook_terms ADD COLUMN cover_stored_name VARCHAR(255);

ALTER TABLE yearbook_groups ADD COLUMN school_year SMALLINT UNSIGNED;

ALTER TABLE yearbook_people
  ADD COLUMN school_year SMALLINT UNSIGNED,
  MODIFY role ENUM('secretary','deputy_secretary','committee_member','student_association_president','group_member','group_chair','group_deputy_chair','group_committee_member') NOT NULL;
