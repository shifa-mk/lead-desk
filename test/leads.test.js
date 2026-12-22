import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, addUser } from './helpers.js';

test('health check responds', async () => {
  const t = await startTestServer();
  const res = await t.request('/api/health');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { ok: true });
  await t.close();
});

test('enquiry form creates a lead and sends a thank-you email', async () => {
  const t = await startTestServer();
  const res = await t.request('/api/leads', {
    method: 'POST',
    body: { name: 'Test Person', email: 'test@mail.example', message: 'Hello' },
  });
  assert.equal(res.status, 201);
  assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM leads').get().n, 1);
  assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM outbox').get().n, 1);
  await t.close();
});

test('enquiry form rejects a missing email', async () => {
  const t = await startTestServer();
  const res = await t.request('/api/leads', { method: 'POST', body: { name: 'A', message: 'Hi' } });
  assert.equal(res.status, 400);
  await t.close();
});

test('admin can list leads', async () => {
  const t = await startTestServer();
  addUser(t.db, { id: 1, role: 'admin', team: 'sales' });
  await t.request('/api/leads', { method: 'POST', body: { name: 'A', email: 'a@mail.example', message: 'Hi' } });
  const res = await t.request('/api/leads', { userId: 1 });
  assert.equal(res.status, 200);
  assert.equal(res.body.length, 1);
  await t.close();
});
test('manager sees only their own team leads', async () => {
  const t = await startTestServer();
  addUser(t.db, { id: 2, role: 'manager', team: 'sales' });
  for (const team of ['sales', 'accounts']) {
    await t.request('/api/leads', {
      method: 'POST',
      body: { name: 'A', email: 'a@mail.example', message: 'Hi', team },
    });
  }
  const res = await t.request('/api/leads', { userId: 2 });
  assert.deepEqual(res.body.map((l) => l.team), ['sales']);
  await t.close();
});
test('manager cannot open or add notes to another team lead', async () => {
  const t = await startTestServer();
  addUser(t.db, { id: 2, role: 'manager', team: 'sales' });
  const created = await t.request('/api/leads', {
    method: 'POST',
    body: { name: 'A', email: 'a@mail.example', message: 'Hi', team: 'accounts' },
  });
  const path = `/api/leads/${created.body.id}`;

  const view = await t.request(path, { userId: 2 });
  assert.equal(view.status, 404);

  const note = await t.request(`${path}/notes`, { method: 'POST', userId: 2, body: { text: 'Hello' } });
  assert.equal(note.status, 404);
  await t.close();
});
test('leads today is the same on every API copy', async () => {
  const first = await startTestServer();
  const second = await startTestServer({ db: first.db });
  await first.request('/api/leads', {
    method: 'POST',
    body: { name: 'A', email: 'a@mail.example', message: 'Hi' },
  });

  const res = await second.request('/api/stats');
  await first.close();
  await second.close();

  assert.equal(res.body.leadsToday, 1);
});test('leads today is the same on every API copy', async () => {
  const first = await startTestServer();
  const second = await startTestServer({ db: first.db });
  await first.request('/api/leads', {
    method: 'POST',
    body: { name: 'A', email: 'a@mail.example', message: 'Hi' },
  });

  const res = await second.request('/api/stats');
  await first.close();
  await second.close();

  assert.equal(res.body.leadsToday, 1);
});
test('listing leads uses the same number of queries for any list size', async () => {
  const t = await startTestServer();
  addUser(t.db, { id: 1, role: 'admin', team: 'sales' });
  const addLead = () =>
    t.db.exec("INSERT INTO leads (name, email, message) VALUES ('A', 'a@mail.example', 'Hi')");

  let queries = 0;
  const prepare = t.db.prepare.bind(t.db);
  t.db.prepare = (sql) => {
    queries += 1;
    return prepare(sql);
  };
  const countQueries = async () => {
    queries = 0;
    await t.request('/api/leads', { userId: 1 });
    return queries;
  };

  addLead();
  const withOne = await countQueries();
  addLead();
  addLead();
  const withThree = await countQueries();
  await t.close();

  assert.equal(withThree, withOne);
});
test('tapping Send twice creates one lead and one email', async () => {
  const t = await startTestServer();
  const body = { name: 'A', email: 'a@mail.example', message: 'Hi', submission_id: 'same-id' };
  const send = () => t.request('/api/leads', { method: 'POST', body });

  await Promise.all([send(), send()]);
  const leads = t.db.prepare('SELECT COUNT(*) AS n FROM leads').get().n;
  const emails = t.db.prepare('SELECT COUNT(*) AS n FROM outbox').get().n;
  await t.close();

  assert.equal(leads, 1);
  assert.equal(emails, 1);
});