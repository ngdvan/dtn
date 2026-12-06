ALTER TABLE yearbook_people
  ADD COLUMN secondary_role ENUM('secretary','deputy_secretary','committee_member','student_association_president') AFTER role;

ALTER TABLE yearbook_groups
  ADD COLUMN organization ENUM('youth_union','student_association') NOT NULL DEFAULT 'youth_union' AFTER school_year;

UPDATE yearbook_groups
SET organization = 'student_association'
WHERE name COLLATE utf8mb4_0900_ai_ci LIKE '%hội sinh viên%'
   OR name COLLATE utf8mb4_0900_ai_ci LIKE '%student association%';
