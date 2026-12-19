'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createManualSportsEventsStore } = require('../../src/modules/sports/manualSportsEvents');

function fixture() {
  return { sport:'football', league:'Premier League', date:'2026-12-20T15:00:00Z', homeName:'Arsenal', awayName:'Chelsea', homeScore:null, awayScore:null, status:'NS' };
}

test('manual events support persistent create, update, list and soft delete with audit', async () => {
  let rows = [];
  const audit = [];
  const store = createManualSportsEventsStore({
    load: async () => rows,
    save: async (next) => { rows = next; return true; },
    appendAudit: async (entry) => { audit.push(entry); return true; },
    persistent: () => true,
  });
  const created = await store.create(fixture(), { email:'owner@example.test' });
  assert.equal(created.isManual, true);
  assert.equal((await store.list({ mode:'upcoming' })).length, 1);
  const updated = await store.update(created.id, { homeScore:2, awayScore:1, status:'FT' }, { email:'owner@example.test' });
  assert.equal(updated.isFinished, true);
  assert.equal((await store.list({ mode:'results' })).length, 1);
  assert.deepEqual(await store.remove(created.id, { email:'owner@example.test' }), { id:created.id, deleted:true });
  assert.equal((await store.list()).length, 0);
  assert.deepEqual(audit.map(x=>x.action), ['sports_event.created','sports_event.updated','sports_event.deleted']);
});

test('manual events reject invalid scores and block writes without persistent storage', async () => {
  const store = createManualSportsEventsStore({ load:async()=>[], save:async()=>true, persistent:()=>false });
  await assert.rejects(store.create({ ...fixture(), homeScore:-1 }, {}), { code:'INVALID_EVENT' });
  await assert.rejects(store.create(fixture(), {}), { code:'PERSISTENT_STORAGE_REQUIRED' });
});

test('manual events reject unsupported status and malformed date', async () => {
  const store = createManualSportsEventsStore({ load:async()=>[], save:async()=>true, persistent:()=>true, appendAudit:async()=>true });
  await assert.rejects(store.create({ ...fixture(), status:'GOAL' }, {}), { code:'INVALID_EVENT' });
  await assert.rejects(store.create({ ...fixture(), date:'tomorrow' }, {}), { code:'INVALID_EVENT' });
});
