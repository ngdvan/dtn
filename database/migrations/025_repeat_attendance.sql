ALTER TABLE checkin_participants CHANGE COLUMN direction legacy_direction ENUM('in','out') NULL DEFAULT NULL;
