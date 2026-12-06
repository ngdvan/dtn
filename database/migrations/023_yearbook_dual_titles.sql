-- A failed run can leave either column in place because ALTER TABLE commits independently.
SET @yearbook_ddl = IF(
  EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'yearbook_people' AND column_name = 'secondary_role'
  ),
  'SELECT 1',
  'ALTER TABLE yearbook_people ADD COLUMN secondary_role ENUM(''secretary'',''deputy_secretary'',''committee_member'',''student_association_president'') AFTER role'
);
PREPARE yearbook_ddl FROM @yearbook_ddl;
EXECUTE yearbook_ddl;
DEALLOCATE PREPARE yearbook_ddl;

SET @yearbook_ddl = IF(
  EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'yearbook_groups' AND column_name = 'organization'
  ),
  'SELECT 1',
  'ALTER TABLE yearbook_groups ADD COLUMN organization ENUM(''youth_union'',''student_association'') NOT NULL DEFAULT ''youth_union'' AFTER school_year'
);
PREPARE yearbook_ddl FROM @yearbook_ddl;
EXECUTE yearbook_ddl;
DEALLOCATE PREPARE yearbook_ddl;

UPDATE yearbook_groups
SET organization = 'student_association'
WHERE CONVERT(name USING utf8mb4) COLLATE utf8mb4_unicode_ci LIKE '%hội sinh viên%'
   OR CONVERT(name USING utf8mb4) COLLATE utf8mb4_unicode_ci LIKE '%student association%';
