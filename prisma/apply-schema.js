require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

async function run() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL not set');

  const conn = await mysql.createConnection({ uri: url, multipleStatements: true });
  const [rows] = await conn.query('SELECT VERSION() AS version');
  const version = rows[0].version;
  console.log('Connected to MySQL version:', version);

  let sql = fs.readFileSync(path.join(__dirname, 'init.sql'), 'utf8').replace(/^\uFEFF/, '');

  // Adapt for MySQL 5.5 / 5.6 compatibility if needed
  const majorMinor = version.split('.').slice(0, 2).map(Number);
  const isLegacyMysql = majorMinor[0] < 5 || (majorMinor[0] === 5 && majorMinor[1] < 7);

  if (isLegacyMysql) {
    console.log('Legacy MySQL detected (<5.7). Adapting DDL for compatibility...');
    sql = sql
      .replace(/DATETIME\(3\)/g, 'DATETIME')
      .replace(/ DEFAULT CURRENT_TIMESTAMP\(3\)/g, '')
      .replace(/`notificationPrefs` JSON NULL/g, '`notificationPrefs` LONGTEXT NULL')
      .replace(/`metadata` JSON NULL/g, '`metadata` LONGTEXT NULL')
      .replace(/`variables` JSON NULL/g, '`variables` LONGTEXT NULL');
  }

  // Split by semicolon followed by newline to execute safely
  const statements = sql
    .split(/;\r?\n/)
    .map((s) => s.replace(/^--.*$/gm, '').trim())
    .filter((s) => s.length > 0);

  for (const stmt of statements) {
    try {
      await conn.query(stmt);
    } catch (err) {
      if (err.code === 'ER_TABLE_EXISTS_ERROR' || err.code === 'ER_DUP_KEYNAME') {
        continue;
      }
      console.error('Failed statement:', stmt.slice(0, 120));
      throw err;
    }
  }

  console.log(`Executed ${statements.length} DDL statements successfully.`);
  await conn.end();
}

run().catch((err) => {
  console.error('Schema apply error:', err);
  process.exit(1);
});
