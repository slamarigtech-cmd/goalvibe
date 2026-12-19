'use strict';

const crypto = require('crypto');
const sharedCache = require('../../sharedCache');

const EVENTS_KEY = 'goalvibe:sports:manual-events:v1';
const AUDIT_KEY = 'goalvibe:admin:audit:v1';
const VALID_STATUSES = new Set(['NS','1H','HT','2H','ET','P','FT','AET','PEN','PST','CANC','SUSP','INT']);
const VALID_SPORTS = new Set(['football','basketball','hockey','tennis','cricket','rugby','baseball','volleyball','handball','other']);

function fail(code, message) { throw Object.assign(new Error(message), { code }); }
function cleanText(value, max = 120) {
  const result = String(value ?? '').trim();
  if (!result || result.length > max) fail('INVALID_EVENT', 'Required text fields must be present and within the allowed length.');
  return result;
}
function normalizeEvent(input, existing = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('INVALID_EVENT', 'Event payload must be an object.');
  const sport = String(input.sport ?? existing.sport ?? 'football').trim().toLowerCase();
  if (!VALID_SPORTS.has(sport)) fail('INVALID_EVENT', 'Unsupported sport.');
  const date = String(input.date ?? existing.date ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})?)?$/.test(date) || Number.isNaN(Date.parse(date))) {
    fail('INVALID_EVENT', 'A valid ISO date or datetime is required.');
  }
  const status = String(input.statusShort ?? input.status ?? existing.statusShort ?? 'NS').toUpperCase();
  if (!VALID_STATUSES.has(status)) fail('INVALID_EVENT', 'Unsupported match status.');
  const score = (value, fallback) => {
    const candidate = value === undefined ? fallback : value;
    if (candidate === null || candidate === undefined || candidate === '') return null;
    const number = Number(candidate);
    if (!Number.isInteger(number) || number < 0 || number > 99) fail('INVALID_EVENT', 'Scores must be whole numbers from 0 to 99.');
    return number;
  };
  const homeScore = score(input.homeScore, existing.homeScore);
  const awayScore = score(input.awayScore, existing.awayScore);
  const isFinished = ['FT','AET','PEN'].includes(status);
  const isLive = ['1H','HT','2H','ET','P','INT'].includes(status);
  return {
    ...existing,
    sport: sport[0].toUpperCase() + sport.slice(1),
    league: cleanText(input.league ?? existing.league, 120),
    date,
    homeName: cleanText(input.homeName ?? existing.homeName, 120),
    awayName: cleanText(input.awayName ?? existing.awayName, 120),
    homeScore, awayScore, statusShort: status,
    minute: String(input.minute ?? existing.minute ?? '').slice(0, 12),
    venue: String(input.venue ?? existing.venue ?? '').trim().slice(0, 160),
    country: String(input.country ?? existing.country ?? '').trim().slice(0, 100),
    season: String(input.season ?? existing.season ?? '').trim().slice(0, 40),
    round: String(input.round ?? existing.round ?? '').trim().slice(0, 80),
    isLive, isFinished, isUpcoming: !isLive && !isFinished && !['PST','CANC','SUSP'].includes(status),
    source: 'admin', isManual: true,
    notes: String(input.notes ?? existing.notes ?? '').trim().slice(0, 1000),
  };
}

function createManualSportsEventsStore({
  load = () => sharedCache.get(EVENTS_KEY),
  save = (value) => sharedCache.set(EVENTS_KEY, value, 31536000, 31536000),
  appendAudit = async (entry) => {
    const rows = await sharedCache.get(AUDIT_KEY);
    const saved = await sharedCache.set(AUDIT_KEY, [entry, ...(Array.isArray(rows) ? rows : [])].slice(0, 1000), 31536000, 31536000);
    return saved;
  },
  persistent = () => sharedCache.isSharedConfigured(),
} = {}) {
  async function read() {
    const rows = await load();
    return Array.isArray(rows) ? rows.filter((row) => row && row.deletedAt == null) : [];
  }
  async function persist(rows, action, targetId, actor, before, after) {
    if (!persistent()) fail('PERSISTENT_STORAGE_REQUIRED', 'Redis-backed persistent storage is required for manual sports data.');
    const saved = await save(rows);
    if (saved === false) fail('PERSISTENT_STORAGE_FAILED', 'Could not persist manual sports data.');
    const audited = await appendAudit({
      action, targetType: 'sports_event', targetId,
      actor: String(actor?.email || actor?.sub || 'admin'),
      before: before || null, after: after || null,
      createdAt: new Date().toISOString(),
    });
    if (audited === false) fail('AUDIT_WRITE_FAILED', 'The audit record could not be persisted.');
  }
  async function list({ sport, date, mode } = {}) {
    let rows = await read();
    if (sport) rows = rows.filter((row) => row.sport.toLowerCase() === String(sport).toLowerCase());
    if (date) rows = rows.filter((row) => String(row.date).slice(0,10) === date);
    if (mode === 'live') rows = rows.filter((row) => row.isLive);
    if (mode === 'upcoming') rows = rows.filter((row) => row.isUpcoming);
    if (mode === 'results') rows = rows.filter((row) => row.isFinished);
    return rows.sort((a,b) => String(a.date).localeCompare(String(b.date)));
  }
  async function create(input, actor) {
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const event = { id, ...normalizeEvent(input), createdAt: now, updatedAt: now, createdBy: String(actor?.email || actor?.sub || 'admin') };
    const rows = await read();
    rows.push(event);
    await persist(rows, 'sports_event.created', id, actor, null, event);
    return event;
  }
  async function update(id, patch, actor) {
    const rows = await read();
    const index = rows.findIndex((row) => row.id === id);
    if (index < 0) fail('EVENT_NOT_FOUND', 'Manual event was not found.');
    const before = rows[index];
    const after = { ...normalizeEvent(patch, before), id, createdAt: before.createdAt, createdBy: before.createdBy, updatedAt: new Date().toISOString() };
    rows[index] = after;
    await persist(rows, 'sports_event.updated', id, actor, before, after);
    return after;
  }
  async function remove(id, actor) {
    const rows = await read();
    const index = rows.findIndex((row) => row.id === id);
    if (index < 0) fail('EVENT_NOT_FOUND', 'Manual event was not found.');
    const before = rows[index];
    const after = { ...before, deletedAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    rows[index] = after;
    if (!persistent()) fail('PERSISTENT_STORAGE_REQUIRED', 'Redis-backed persistent storage is required for manual sports data.');
    const saved = await save(rows);
    if (saved === false) fail('PERSISTENT_STORAGE_FAILED', 'Could not persist manual event deletion.');
    const audited = await appendAudit({ action:'sports_event.deleted', targetType:'sports_event', targetId:id, actor:String(actor?.email || actor?.sub || 'admin'), before, after:{id,deletedAt:after.deletedAt}, createdAt:after.deletedAt });
    if (audited === false) fail('AUDIT_WRITE_FAILED', 'The audit record could not be persisted.');
    return { id, deleted: true };
  }
  return { list, create, update, remove };
}

module.exports = { createManualSportsEventsStore, normalizeEvent, VALID_SPORTS, VALID_STATUSES };
