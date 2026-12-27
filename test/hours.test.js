process.env.TZ = 'America/Halifax'; // a zone with daylight saving
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as hrs from '../hours.js';

const TODAY = '2026-06-10';
const NOW = new Date('2026-06-10T15:00:00.000Z');
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
let n = 0;
const id = () => `id-${++n}`;
const form = (over) => ({ date: TODAY, org: 'Food Bank', task: 'Sorted cans', hours: '2', minutes: '', ...over });
const value = (over) => hrs.parseEntry(form(over), TODAY).value;
const add = (s, over) => hrs.addEntry(s, value(over), id);
const sign = (s, seen, over) => hrs.signOff(s, { org: seen[0]?.org, seen: seen.map((e) => ({ ...e })), name: 'Pat Example', role: 'Lead', confirmed: true, signature: null, ...over }, NOW, id);
const fields = (over) => hrs.parseEntry(form(over), TODAY).errors.map((e) => e.field);
const roundTrip = (s) => hrs.parseData(JSON.stringify(s));

test('local dates, real dates and time labels', () => {
  assert.equal(hrs.localDate(new Date(2026, 2, 7, 23, 59)), '2026-03-07');
  assert.equal(hrs.isDate('2028-02-29'), true);
  for (const bad of ['2026-02-29', '2026-04-31', '2026-13-01', '1999-01-01', '2026-1-1', '']) assert.equal(hrs.isDate(bad), false, bad);
  assert.deepEqual([0, 45, 60, 210].map(hrs.formatMinutes), ['0 h', '45 min', '1 h', '3 h 30 min']);
});

test('entry input rules', () => {
  assert.deepEqual(fields({}), []);
  assert.deepEqual(fields({ date: '2026-06-11' }), ['date']);
  assert.deepEqual(fields({ org: ' ', task: '' }), ['org', 'task']);
  assert.deepEqual(fields({ org: 'x'.repeat(101), task: 'x'.repeat(301) }), ['org', 'task']);
  assert.deepEqual(fields({ hours: '1.5' }), ['hours']);
  assert.deepEqual(fields({ minutes: '60' }), ['minutes']);
  assert.deepEqual(fields({ hours: '' }), ['hours']);
  assert.deepEqual(fields({ hours: '24', minutes: '1' }), ['hours']);
  assert.deepEqual(fields({ hours: '24' }), []);
  assert.equal(value({ hours: '', minutes: '1' }).minutes, 1);
});

test('organization spelling is reused; day limit is 24 h', () => {
  const s = hrs.emptyState();
  add(s, { org: 'Red  Cross', hours: '23' });
  assert.equal(add(s, { org: ' red cross ', hours: '1' }).org, 'Red Cross');
  assert.throws(() => add(s, { hours: '', minutes: '1' }), /more than 24 hours/);
  add(s, { date: '2026-06-09' });
  assert.equal(s.entries.length, 3);
});

test('entry limit', () => {
  const s = hrs.emptyState();
  s.entries = Array(hrs.MAX_ENTRIES).fill({ date: '2026-01-01', minutes: 0 });
  assert.throws(() => add(s), /most this app holds/);
});

test('editing removes only that sign-off; no change keeps it', () => {
  const s = hrs.emptyState();
  const a = add(s);
  const b = add(s, { date: '2026-06-09' });
  sign(s, [a, b]);
  assert.deepEqual(hrs.updateEntry(s, { ...a }, value({ org: 'food bank' })), { changed: false, unsigned: false });
  assert.ok(a.signoffId);
  assert.deepEqual(hrs.updateEntry(s, { ...a }, value({ hours: '3' })), { changed: true, unsigned: true });
  assert.equal(a.signoffId, null);
  assert.ok(b.signoffId);
  assert.equal(s.signoffs.length, 1);
  hrs.updateEntry(s, { ...b }, value({ date: '2026-06-09', task: 'Other' }));
  assert.equal(s.signoffs.length, 0);
  assert.throws(() => hrs.updateEntry(s, { ...b, task: 'stale' }, value()), /another tab/);
  roundTrip(s);
});

test('delete and undo bring the sign-off back', () => {
  const s = hrs.emptyState();
  const a = add(s);
  add(s, { date: '2026-06-09' });
  sign(s, [a], { signature: PNG });
  const before = structuredClone(s);
  const gone = hrs.deleteEntry(s, a.id);
  assert.equal(s.signoffs.length, 0);
  hrs.restoreEntry(s, gone);
  assert.deepEqual(s, before);
  const again = hrs.deleteEntry(s, a.id);
  add(s, { hours: '23' });
  assert.throws(() => hrs.restoreEntry(s, again), /more than 24 hours/);
});

test('sign-off rules', () => {
  const s = hrs.emptyState();
  const a = add(s);
  const b = add(s, { date: '2026-06-09' });
  assert.throws(() => sign(s, [], { name: ' ', role: '', confirmed: false }), (e) => {
    assert.deepEqual(e.errors.map((x) => x.field), ['sign-entries', 'signer-name', 'signer-role', 'confirm-hours']);
    return true;
  });
  assert.throws(() => sign(s, [a], { signature: 'data:image/svg+xml;base64,AA==' }), /NOT SIGNED/);
  assert.throws(() => sign(s, [{ ...a, minutes: 1 }]), /changed/);
  assert.equal(s.signoffs.length, 0);
  const signoff = sign(s, [a]);
  assert.equal(signoff.signature, null);
  assert.equal(signoff.signedAt, NOW.toISOString());
  assert.equal(b.signoffId, null);
  assert.throws(() => sign(s, [a]), /changed/);
  assert.deepEqual(hrs.totals(s), { all: 240, signed: 120, unsigned: 120 });
});

test('student name and goal', () => {
  assert.deepEqual(hrs.parseStudent({ name: ' Sam  Sample ', goal: '40' }).value, { name: 'Sam Sample', goalMinutes: 2400 });
  assert.deepEqual(hrs.parseStudent({ name: '', goal: '' }).errors, []);
  for (const goal of ['0', '1.5', '-1', '10001', 'x']) assert.equal(hrs.parseStudent({ goal }).errors[0].field, 'goal', goal);
});

test('grouping and order', () => {
  const s = hrs.emptyState();
  add(s, { org: 'B', date: '2026-06-01', task: 'first' });
  add(s, { org: 'A', date: '2026-06-05', task: 'second' });
  add(s, { org: 'B', date: '2026-06-05', task: 'third' });
  assert.deepEqual(hrs.newestFirst(s.entries).map((e) => e.task), ['third', 'second', 'first']);
  assert.deepEqual(hrs.byOrg(s).map((o) => [o.org, o.minutes]), [['A', 120], ['B', 240]]);
});

test('sample data is valid', () => {
  const s = hrs.sampleData(TODAY, id);
  assert.deepEqual(roundTrip(s), s);
});

test('parse rejects damaged and hostile data', () => {
  const s = hrs.emptyState();
  const a = add(s, { task: '<img src=x onerror=alert(1)>' });
  add(s, { org: 'Other', date: '2026-06-09' });
  sign(s, [a], { signature: PNG });
  assert.equal(roundTrip(s).entries[0].task, '<img src=x onerror=alert(1)>');
  const bad = (change) => {
    const copy = structuredClone(s);
    change(copy, copy.entries[0], copy.signoffs[0]);
    assert.throws(() => roundTrip(copy), Error, change.toString());
  };
  bad((d) => { d.version = 2; });
  bad((d) => { d.extra = 1; });
  bad((d) => { d.student = null; });
  bad((d) => { d.student.name = 5; });
  bad((d) => { d.student.goalMinutes = 90; });
  bad((d) => { d.entries = {}; });
  bad((d) => { d.entries.push(null); });
  bad((d, e) => { e.extra = 1; });
  bad((d, e) => { e.id = '"><x'; });
  bad((d, e) => { d.entries[1].id = e.id; });
  bad((d, e, x) => { e.id = x.id; });
  bad((d, e) => { e.date = '2026-02-30'; });
  bad((d, e) => { e.org = ''; });
  bad((d, e) => { e.task = 'x'.repeat(301); });
  bad((d, e) => { e.minutes = 1.5; });
  bad((d, e) => { e.minutes = 0; });
  bad((d, e) => { e.minutes = '60'; });
  bad((d, e) => { d.entries[1].date = e.date; d.entries[1].minutes = 1440; });
  bad((d, e) => { e.signoffId = 'nope'; });
  bad((d) => { d.entries[1].signoffId = d.signoffs[0].id; }); // other organization
  bad((d, e) => { e.signoffId = null; }); // orphan sign-off
  bad((d, e, x) => { x.name = 'x'.repeat(101); });
  bad((d, e, x) => { x.signedAt = '2026-02-30T00:00:00.000Z'; });
  bad((d, e, x) => { x.signature = 'https://example.com/a.png'; });
  bad((d, e, x) => { x.signature = 'data:image/png;base64,AA" onload="x'; });
  bad((d, e, x) => { x.signature = `data:image/png;base64,${'A'.repeat(hrs.MAX_SIGNATURE)}`; });
  assert.throws(() => hrs.parseData('{broken'), /readable JSON/);
  assert.throws(() => hrs.parseData(' '.repeat(hrs.MAX_BYTES + 1)), /too big/);
});
