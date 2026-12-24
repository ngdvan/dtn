#!/usr/bin/env node
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
require('dotenv').config();

const migrationDir = path.join(__dirname, '..', 'database', 'migrations');
const migrationPattern = /^(\d{3,})_[a-z0-9_]+\.sql$/;
const baselineArgument = process.argv.find(argument => argument.startsWith('--baseline='));
const baseline = baselineArgument ? Number(baselineArgument.split('=', 2)[1]) : null;
const dryRun = process.argv.includes('--dry-run');

if (baselineArgument && (!Number.isInteger(baseline) || baseline < 0)) {
  console.error('The baseline must be a non-negative migration number, for example --baseline=003.');
  process.exit(1);
}

const config = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME,
  charset: 'utf8mb4',
  multipleStatements: true
};

if (!config.user || !config.database) {
  console.error('DB_USER and DB_NAME must be configured in the environment or .env file.');
  process.exit(1);
}

const migrations = fs.readdirSync(migrationDir)
  .filter(filename => migrationPattern.test(filename))
  .sort()
  .map(filename => {
    const sql = fs.readFileSync(path.join(migrationDir, filename), 'utf8');
    return {
      filename,
      number: Number(filename.match(migrationPattern)[1]),
      sql,
      checksum: crypto.createHash('sha256').update(sql).digest('hex')
    };
  });

async function schemaHas(connection, table, column = null) {
  const sql = column
    ? 'SELECT 1 FROM information_schema.columns WHERE table_schema=? AND table_name=? AND column_name=? LIMIT 1'
    : 'SELECT 1 FROM information_schema.tables WHERE table_schema=? AND table_name=? LIMIT 1';
  const parameters = column ? [config.database, table, column] : [config.database, table];
  const [rows] = await connection.execute(sql, parameters);
  return rows.length > 0;
}

async function detectLegacyMigrations(connection) {
  const detected = new Set();
  if (await schemaHas(connection, 'activity_teams') &&
      await schemaHas(connection, 'task_assignees') &&
      await schemaHas(connection, 'tasks', 'start_date')) detected.add(2);
  if (await schemaHas(connection, 'task_attachments')) detected.add(3);
  if (await schemaHas(connection, 'documents')) detected.add(4);
  if (await schemaHas(connection, 'documents', 'visibility')) detected.add(5);
  if (await schemaHas(connection, 'activities', 'proposal_document_url')) detected.add(6);
  if (await schemaHas(connection, 'user_teams', 'is_vice_lead')) detected.add(7);
  if (await schemaHas(connection, 'tasks', 'assigned_by')) detected.add(8);
  if (await schemaHas(connection, 'notifications')) detected.add(9);
  if (await schemaHas(connection, 'notifications', 'activity_id')) detected.add(10);
  if (await schemaHas(connection, 'updates', 'tagged_user_id')) detected.add(11);
  if (await schemaHas(connection, 'activities', 'is_public')) detected.add(12);
  if (await schemaHas(connection, 'update_tagged_users')) detected.add(14);
  if (await schemaHas(connection, 'users', 'class_number')) detected.add(15);
  if (await schemaHas(connection, 'notifications', 'push_status')) detected.add(16);
  if (await schemaHas(connection, 'activity_description_attachments')) detected.add(17);
  if (await schemaHas(connection, 'tasks', 'self_reported_by')) detected.add(18);
  if (await schemaHas(connection, 'yearbook_audit_log')) detected.add(19);
  if (await schemaHas(connection, 'yearbook_groups') && await schemaHas(connection, 'yearbook_people', 'group_id')) detected.add(20);
  if (await schemaHas(connection, 'user_roles')) detected.add(21);
  if (await schemaHas(connection, 'yearbook_terms', 'cover_stored_name') &&
      await schemaHas(connection, 'yearbook_groups', 'school_year') &&
      await schemaHas(connection, 'yearbook_people', 'school_year')) detected.add(22);
  if (await schemaHas(connection, 'yearbook_people', 'secondary_role') &&
      await schemaHas(connection, 'yearbook_groups', 'organization')) detected.add(23);
  if (await schemaHas(connection, 'checkin_events') && await schemaHas(connection, 'checkin_participants')) detected.add(24);
  if (await schemaHas(connection, 'checkin_participants', 'legacy_direction')) detected.add(25);
  if (await schemaHas(connection, 'checkin_operators')) detected.add(26);
  return migrations.filter(migration => detected.has(migration.number));
}

function checksumMatches(migration, recordedChecksum) {
  if (migration.checksum === recordedChecksum) return true;

  // The original 023 completed successfully on MySQL 8. Keep its history and group assignments.
  return migration.filename === '023_yearbook_dual_titles.sql'
    && recordedChecksum === '9ecc39928e5a123ffca87a1552192a1432c64927cc79b72da85973cdf96ed739'
    && migration.checksum === 'a72b87e638d9486a755461de6ae49868b645621dfd5b61120c3d967157c961a6';
}

async function run() {
  const connection = await mysql.createConnection(config);
  let locked = false;

  try {
    const [[lock]] = await connection.query("SELECT GET_LOCK('seee_activity_hub_migrations', 30) AS acquired");
    if (lock.acquired !== 1) throw new Error('Could not acquire the database migration lock.');
    locked = true;

    await connection.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      filename VARCHAR(255) PRIMARY KEY,
      checksum CHAR(64) NOT NULL,
      applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

    let [rows] = await connection.query('SELECT filename, checksum FROM schema_migrations');
    if (!rows.length && baseline === null) {
      const detected = await detectLegacyMigrations(connection);
      for (const migration of detected) {
        await connection.execute(
          'INSERT INTO schema_migrations(filename, checksum) VALUES(?, ?)',
          [migration.filename, migration.checksum]
        );
        console.log(`Detected existing schema: ${migration.filename}`);
      }
    }

    if (baseline !== null) {
      const selected = migrations.filter(migration => migration.number <= baseline);
      if (!selected.length || baseline > migrations.at(-1).number) {
        throw new Error(`Baseline ${String(baseline).padStart(3, '0')} does not match the available migrations.`);
      }
      for (const migration of selected) {
        await connection.execute(
          'INSERT IGNORE INTO schema_migrations(filename, checksum) VALUES(?, ?)',
          [migration.filename, migration.checksum]
        );
      }
      console.log(`Baselined migrations through ${String(baseline).padStart(3, '0')}.`);
    }

    [rows] = await connection.query('SELECT filename, checksum FROM schema_migrations');
    const applied = new Map(rows.map(row => [row.filename, row.checksum]));

    for (const migration of migrations) {
      if (applied.has(migration.filename)) {
        if (!checksumMatches(migration, applied.get(migration.filename))) {
          throw new Error(`Applied migration was modified: ${migration.filename}`);
        }
        continue;
      }
      if (dryRun) {
        console.log(`Pending: ${migration.filename}`);
        continue;
      }

      console.log(`Applying: ${migration.filename}`);
      await connection.query(migration.sql);
      await connection.execute(
        'INSERT INTO schema_migrations(filename, checksum) VALUES(?, ?)',
        [migration.filename, migration.checksum]
      );
      console.log(`Applied:  ${migration.filename}`);
    }

    if (dryRun) console.log('Dry run complete; no migrations were applied.');
    else console.log('Database is up to date.');
  } finally {
    if (locked) await connection.query("SELECT RELEASE_LOCK('seee_activity_hub_migrations')");
    await connection.end();
  }
}

run().catch(error => {
  console.error(`Migration failed: ${error.message}`);
  process.exitCode = 1;
});
