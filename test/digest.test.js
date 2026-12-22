import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, migrate } from '../server/db.js';
import { runDigest } from '../server/lib/digest.js';

// Production (Lambda) runs on UTC.
process.env.TZ = 'UTC';

test('digest includes leads from just after midnight IST', async () => {
  const db = openDb();
  migrate(db);
  db.prepare('INSERT INTO leads (name, email, message, created_at) VALUES (?, ?, ?, ?)').run(
    'Night Lead',
    'night@mail.example',
    'Hi',
    new Date('2026-12-21T02:00:00+05:30').toISOString(),
  );
  const mailer = { send: async () => {} };

  const result = await runDigest(db, mailer, new Date('2026-12-22T09:00:00+05:30'));

  assert.equal(result.count, 1);
});