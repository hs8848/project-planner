import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocate, featureKey, newProject, planningView, remove } from '../web/model.js';
import { request, workspace } from '../web/workspace.js';
import { formatDate } from '../web/views.js';

test('display dates use a padded day, English month, and two-digit year', () => {
  assert.equal(formatDate('2027-01-04'), '04-Jan-27');
  assert.equal(formatDate('2027-12-31'), '31-Dec-27');
});

const sprints = ['S-001', 'S-002', 'S-003'].map(id => ({ id }));
const feature = { stream: 'FX', id: '001', name: 'Portfolio', ba: 4, dev: 2, qa: 0, total: 6 };
const initial = { ...newProject('Roadmap'), features: [feature], capacity: { 'S-002': { ba: 3, dev: 4, qa: 0 } } };

test('one allocation per role, no capacity constraint, and removal restores work', () => {
  const key = featureKey(feature);
  const allocated = allocate(initial, sprints, key, 'ba', 'S-003');
  assert.deepEqual(planningView(allocated, sprints).tasks[0].remaining, { ba: 0, dev: 2, qa: 0 });
  assert.throws(() => allocate(allocated, sprints, key, 'ba', 'S-001'), /already allocated/);
  assert.throws(() => allocate(allocated, sprints, key, 'qa', 'S-001'), /remaining effort/);
  assert.throws(() => allocate(allocated, sprints, key, 'dev', 'S-027'), /Choose a sprint/);
  const completed = allocate(allocated, sprints, key, 'dev', 'S-001');
  const { schedule, tasks } = planningView(completed, sprints);
  assert.deepEqual(tasks, []);
  assert.equal(schedule[0].totals.dev, 2);
  assert.equal(schedule[0].balance, null);
  assert.equal(schedule[2].carried, true);
  assert.deepEqual(schedule[2].balance, { ba: -1, dev: 4, qa: 0 });
  assert.equal(planningView(remove(completed, completed.assignments[1]), sprints).tasks[0].remaining.dev, 2);
  assert.deepEqual(initial.assignments, []);
});

test('decimal allocation totals do not turn a zero balance into a deficit', () => {
  const second = { ...feature, stream: 'Equities', ba: 0.2 };
  const first = { ...feature, ba: 0.1 };
  const draft = { ...initial, features: [first, second], capacity: { 'S-002': { ba: 0.3, dev: 4, qa: 0 } } };
  const planned = allocate(allocate(draft, sprints, featureKey(first), 'ba', 'S-002'), sprints, featureKey(second), 'ba', 'S-002');
  const sprint = planningView(planned, sprints).schedule[1];
  assert.equal(sprint.totals.ba, 0.3);
  assert.equal(sprint.balance.ba, 0);
  assert.equal(sprint.carried, false);
});

test('logout submits every dirty draft and retains them if saving fails', async () => {
  let fail = true;
  let body;
  let id = 0;
  const store = workspace(async (path, payload) => {
    if (path === '/logout') {
      body = payload;
      if (fail) throw new Error('storage unavailable');
    } else if (payload === undefined) return newProject('Restored');
    else return { version: 'saved-version' };
  }, () => String(++id));
  const first = store.create(newProject('First'));
  const second = store.create(newProject('Second'));
  const clean = store.create(newProject('Clean'));
  assert.equal(await store.save(clean), 'saved-version');
  await assert.rejects(store.logout(), /storage unavailable/);
  assert.equal(store.drafts.size, 3);
  assert.deepEqual([...store.dirty], [first, second]);
  assert.deepEqual(Object.keys(body), [first, second]);
  await store.load(first, 'previous', true);
  assert.equal(store.drafts.get(first).name, 'Restored');
  fail = false;
  await store.logout();
  assert.equal(body[first].name, 'Restored');
  assert.equal(store.drafts.size + store.dirty.size, 0);
});

test('request reports validation details and non-JSON errors', async () => {
  await assert.rejects(request('/snapshot', {}, async (url, options) => {
    assert.equal(url, '/api/snapshot');
    assert.equal(options.method, 'POST');
    return Response.json({ detail: [{ loc: ['body', 'name'], msg: 'Missing' }] }, { status: 422 });
  }), /body.name: Missing/);
  await assert.rejects(request('/projects', undefined, async () => new Response('oops', { status: 503 })), /503/);
});
