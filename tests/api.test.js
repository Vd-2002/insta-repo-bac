const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const prisma = require('../src/config/prisma');

let server;
let baseUrl;
let tokenA;
let tokenB;
let createdLeadId;
let createdContactId;

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}/api`;
      resolve();
    });
  });
});

test.after(async () => {
  await prisma.user.deleteMany({
    where: { email: { in: ['test-a@leadflow.io', 'test-b@leadflow.io'] } },
  });
  await prisma.$disconnect();
  if (server) server.close();
});

test('GET /api/health returns ok', async () => {
  const res = await fetch(`${baseUrl}/health`);
  const json = await res.json();
  assert.equal(res.status, 200);
  assert.equal(json.success, true);
  assert.equal(json.status, 'ok');
});

test('Auth register, login, and protected /me', async () => {
  const regA = await fetch(`${baseUrl}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'User A', email: 'test-a@leadflow.io', password: 'Password123' }),
  });
  const regAJson = await regA.json();
  assert.equal(regA.status, 201);
  assert.ok(regAJson.data.token);
  tokenA = regAJson.data.token;

  const regB = await fetch(`${baseUrl}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'User B', email: 'test-b@leadflow.io', password: 'Password123' }),
  });
  const regBJson = await regB.json();
  assert.equal(regB.status, 201);
  tokenB = regBJson.data.token;

  const meRes = await fetch(`${baseUrl}/auth/me`, {
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  const meJson = await meRes.json();
  assert.equal(meRes.status, 200);
  assert.equal(meJson.data.email, 'test-a@leadflow.io');
});

test('Create lead, reuse contact, and enforce multi-tenant isolation', async () => {
  const leadRes = await fetch(`${baseUrl}/leads`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({
      contactName: 'Test Contact',
      instagramUsername: '@testagency',
      companyName: 'Test Agency',
      source: 'INSTAGRAM',
      estimatedValue: 35000,
    }),
  });
  const leadJson = await leadRes.json();
  assert.equal(leadRes.status, 201);
  createdLeadId = leadJson.data.id;
  createdContactId = leadJson.data.contactId;

  // Creating another contact with same IG handle reuses existing contact
  const contactRes = await fetch(`${baseUrl}/contacts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({
      name: 'Test Contact',
      instagramUsername: '@testagency',
    }),
  });
  const contactJson = await contactRes.json();
  assert.equal(contactJson.data.id, createdContactId);
  assert.equal(contactJson.reused, true);

  // User B cannot access User A's lead
  const isoRes = await fetch(`${baseUrl}/leads/${createdLeadId}`, {
    headers: { Authorization: `Bearer ${tokenB}` },
  });
  assert.equal(isoRes.status, 404);
});

test('Create opportunity on existing contact and close deal', async () => {
  const oppRes = await fetch(`${baseUrl}/opportunities`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({
      contactId: createdContactId,
      title: 'Test Agency - Digital Marketing',
      serviceName: 'Digital Marketing',
      estimatedValue: 30000,
    }),
  });
  const oppJson = await oppRes.json();
  assert.equal(oppRes.status, 201);
  assert.equal(oppJson.data.contactId, createdContactId);

  const dealRes = await fetch(`${baseUrl}/deals`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({
      contactId: createdContactId,
      opportunityId: oppJson.data.id,
      title: 'Test Agency - Digital Marketing',
      serviceName: 'Digital Marketing',
      dealValue: 30000,
      status: 'WON',
    }),
  });
  const dealJson = await dealRes.json();
  assert.equal(dealRes.status, 201);
  assert.equal(dealJson.data.status, 'WON');
});

test('Instagram webhook verification handles missing or invalid token safely', async () => {
  const res = await fetch(`${baseUrl}/webhooks/instagram?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=12345`);
  assert.equal(res.status, 403);
});

test('GET /callback handles Meta OAuth callback redirect cleanly', async () => {
  const rootUrl = baseUrl.replace('/api', '');
  const res = await fetch(`${rootUrl}/callback?error=access_denied&error_description=User+cancelled`, {
    redirect: 'manual',
  });
  assert.equal(res.status, 302);
  const location = res.headers.get('location') || '';
  assert.ok(location.includes('/settings?ig_error='));
});

