// Pure logic. No DOM, no storage. "today" and "now" are always passed in.
export const VERSION = 1;
export const MAX_ENTRIES = 5000;
export const MAX_TEXT = 100;
export const MAX_TASK = 300;
export const DAY_MINUTES = 24 * 60;
export const MAX_GOAL_HOURS = 10000;
export const MAX_SIGNATURE = 200_000;
export const MAX_BYTES = 10_000_000;

export const emptyState = () => ({ version: VERSION, student: { name: '', goalMinutes: null }, entries: [], signoffs: [] });

export class FieldError extends Error {
  constructor(field, message) {
    super(message);
    this.field = field;
  }
}
const must = (ok, message = 'That entry is no longer there.') => {
  if (!ok) throw new Error(message);
  return ok;
};

// ---- dates and times ----
const pad = (n) => String(n).padStart(2, '0');
export const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const isDate = (s) => typeof s === 'string' && /^20\d\d-\d\d-\d\d$/.test(s)
  && new Date(`${s}T00:00Z`).getUTCDate() === Number(s.slice(8));

export function formatMinutes(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!m) return `${h} h`;
  return h ? `${h} h ${m} min` : `${m} min`;
}

export const clean = (s) => String(s).trim().replace(/\s+/g, ' ');
const fold = (s) => clean(s).toLocaleLowerCase();
export const total = (entries) => entries.reduce((sum, e) => sum + e.minutes, 0);

// ---- input ----
function checkText(errors, field, value, max, missing) {
  if (!value) errors.push({ field, message: missing });
  else if (value.length > max) errors.push({ field, message: `Use ${max} characters or fewer.` });
}

// Takes raw form strings. Returns { errors, value }.
export function parseEntry({ date = '', org = '', task = '', hours = '', minutes = '' }, today) {
  const errors = [];
  const value = { date, org: clean(org), task: clean(task), minutes: 0 };
  if (!isDate(date)) errors.push({ field: 'date', message: 'Pick the date you volunteered.' });
  else if (date > today) errors.push({ field: 'date', message: 'That date is in the future. Log hours after you have done them.' });
  checkText(errors, 'org', value.org, MAX_TEXT, 'Type the name of the organization.');
  checkText(errors, 'task', value.task, MAX_TASK, 'Say what you did.');

  const number = (raw, max) => {
    const s = raw.trim();
    if (s === '') return 0;
    return /^\d{1,2}$/.test(s) && Number(s) <= max ? Number(s) : null;
  };
  const h = number(hours, 24);
  const m = number(minutes, 59);
  if (h === null) errors.push({ field: 'hours', message: 'Hours must be a whole number from 0 to 24.' });
  if (m === null) errors.push({ field: 'minutes', message: 'Minutes must be a whole number from 0 to 59.' });
  if (h !== null && m !== null) {
    value.minutes = h * 60 + m;
    if (value.minutes < 1) errors.push({ field: 'hours', message: 'Type how long you spent, in hours, minutes or both.' });
    else if (value.minutes > DAY_MINUTES) errors.push({ field: 'hours', message: 'One entry cannot be more than 24 hours.' });
  }
  return { errors, value };
}

export function parseStudent({ name = '', goal = '' }) {
  const errors = [];
  const value = { name: clean(name), goalMinutes: null };
  if (value.name.length > MAX_TEXT) errors.push({ field: 'student-name', message: `Use ${MAX_TEXT} characters or fewer.` });
  const g = goal.trim();
  if (g !== '') {
    if (/^\d{1,5}$/.test(g) && Number(g) >= 1 && Number(g) <= MAX_GOAL_HOURS) value.goalMinutes = Number(g) * 60;
    else errors.push({ field: 'goal', message: `Type whole hours from 1 to ${MAX_GOAL_HOURS}, or leave it empty.` });
  }
  return { errors, value };
}

// ---- changes (these edit the state given to them) ----
export const orgNames = (state) => [...new Set(state.entries.map((e) => e.org))].sort((a, b) => a.localeCompare(b));
const spelling = (entries, org) => entries.find((e) => fold(e.org) === fold(org))?.org ?? org;

function checkDay(entries, date, minutes) {
  const already = total(entries.filter((e) => e.date === date));
  if (already + minutes > DAY_MINUTES) {
    throw new FieldError('hours', `That day would have more than 24 hours. ${formatMinutes(already)} is already logged for it.`);
  }
}

const prune = (state) => {
  state.signoffs = state.signoffs.filter((s) => state.entries.some((e) => e.signoffId === s.id));
};

export function addEntry(state, value, newId) {
  must(state.entries.length < MAX_ENTRIES, `There are already ${MAX_ENTRIES} entries, which is the most this app holds.`);
  checkDay(state.entries, value.date, value.minutes);
  const entry = { id: newId(), ...value, org: spelling(state.entries, value.org), signoffId: null };
  state.entries.push(entry);
  return entry;
}

const same = (a, b) => ['date', 'org', 'task', 'minutes'].every((k) => a[k] === b[k]);

// `seen` is the entry as it was when editing began. Returns { changed, unsigned }.
export function updateEntry(state, seen, value) {
  const entry = must(state.entries.find((e) => e.id === seen.id), 'NOT SAVED. This entry was deleted. Press “Cancel edit”.');
  must(same(entry, seen) && entry.signoffId === seen.signoffId, 'NOT SAVED. This entry changed in another tab. Press “Cancel edit” and edit it again.');
  if (same(entry, value)) return { changed: false, unsigned: false };
  const others = state.entries.filter((e) => e !== entry);
  const next = { ...value, org: spelling(others, value.org) };
  if (same(entry, next)) return { changed: false, unsigned: false };
  checkDay(others, next.date, next.minutes);
  const unsigned = entry.signoffId !== null;
  Object.assign(entry, next, { signoffId: null });
  prune(state);
  return { changed: true, unsigned };
}

export function deleteEntry(state, id) {
  const index = state.entries.findIndex((e) => e.id === id);
  must(index >= 0);
  const [entry] = state.entries.splice(index, 1);
  const signoff = state.signoffs.find((s) => s.id === entry.signoffId) ?? null;
  prune(state);
  return { entry, signoff, index };
}

export function restoreEntry(state, { entry, signoff, index }) {
  must(!state.entries.some((e) => e.id === entry.id), 'Cannot undo: that entry is already there.');
  checkDay(state.entries, entry.date, entry.minutes);
  const kept = state.signoffs.find((s) => s.id === signoff?.id);
  const org = kept?.org ?? spelling(state.entries, entry.org);
  if (signoff && !kept) state.signoffs.push({ ...signoff, org });
  state.entries.splice(index, 0, { ...entry, org });
}

const isSignature = (s) => s === null
  || (typeof s === 'string' && s.length <= MAX_SIGNATURE && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(s));

// `seen` is the list of entries the supervisor was shown and left ticked.
export function signOff(state, { org, seen, name, role, confirmed, signature }, now, newId) {
  const value = { name: clean(name), role: clean(role) };
  const errors = [];
  if (!seen.length) errors.push({ field: 'sign-entries', message: 'Tick at least one entry.' });
  checkText(errors, 'signer-name', value.name, MAX_TEXT, 'Type your full name.');
  checkText(errors, 'signer-role', value.role, MAX_TEXT, 'Type your role, for example “Volunteer coordinator”.');
  if (!confirmed) errors.push({ field: 'confirm-hours', message: 'Tick the box to confirm these hours.' });
  if (errors.length) throw Object.assign(new FieldError(errors[0].field, errors[0].message), { errors });
  must(isSignature(signature), 'NOT SIGNED. The drawing is too detailed to save. Press “Clear drawing” and draw it again.');

  const entries = seen.map((was) => {
    const entry = state.entries.find((e) => e.id === was.id);
    must(entry && entry.signoffId === null && entry.org === org && same(entry, was),
      'NOT SIGNED. These entries changed in another tab. Check the list and try again.');
    return entry;
  });
  const signoff = { id: newId(), org, ...value, signedAt: now.toISOString(), signature };
  state.signoffs.push(signoff);
  for (const entry of entries) entry.signoffId = signoff.id;
  return signoff;
}

// ---- views ----
export const newestFirst = (entries) => [...entries].reverse().sort((a, b) => b.date.localeCompare(a.date));

export function byOrg(state) {
  return orgNames(state).map((org) => {
    const entries = state.entries.filter((e) => e.org === org).sort((a, b) => a.date.localeCompare(b.date));
    return { org, entries, minutes: total(entries), unsigned: total(entries.filter((e) => !e.signoffId)) };
  });
}

export function totals(state) {
  const all = total(state.entries);
  const signed = total(state.entries.filter((e) => e.signoffId));
  return { all, signed, unsigned: all - signed };
}

// ---- saved data and backups ----
// Throws with a plain message unless the text is a complete, correct record.
export function parseData(text) {
  const bad = (why) => { throw new Error(why); };
  if (new TextEncoder().encode(text).length > MAX_BYTES) bad('The file is too big.');
  let data;
  try { data = JSON.parse(text); } catch { bad('The file is not readable JSON.'); }
  const only = (o, keys) => o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).every((k) => keys.includes(k));
  const int = (n, max) => Number.isInteger(n) && n >= 1 && n <= max;
  const isText = (s, max) => typeof s === 'string' && s !== '' && s === s.trim() && s.length <= max;
  const isName = (s) => isText(s, MAX_TEXT) && s === clean(s);
  const isId = (s) => typeof s === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(s);
  const isTime = (s) => typeof s === 'string' && /^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(s)
    && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString() === s;

  if (!only(data, ['version', 'student', 'entries', 'signoffs'])) bad('This is not a volunteer hours backup.');
  if (data.version !== VERSION) bad('This file is from a different version of the app.');
  const { student, entries, signoffs } = data;
  if (!only(student, ['name', 'goalMinutes']) || !(student.name === '' || isName(student.name))) bad('The student’s name is not right.');
  if (student.goalMinutes !== null && (!int(student.goalMinutes, MAX_GOAL_HOURS * 60) || student.goalMinutes % 60)) bad('The goal is not right.');
  if (!Array.isArray(entries) || !Array.isArray(signoffs)) bad('The list of entries or sign-offs is missing.');
  if (entries.length > MAX_ENTRIES || signoffs.length > MAX_ENTRIES) bad('There are too many entries.');

  const ids = new Set();
  const byId = new Map();
  for (const s of signoffs) {
    if (!only(s, ['id', 'org', 'name', 'role', 'signedAt', 'signature']) || !isId(s.id) || ids.has(s.id)) bad('A sign-off has a bad or repeated id or unknown fields.');
    if (![s.org, s.name, s.role].every(isName)) bad('A sign-off has a bad organization, name or role.');
    if (!isTime(s.signedAt)) bad('A sign-off has a bad date.');
    if (!isSignature(s.signature)) bad('A sign-off has a bad drawing.');
    ids.add(s.id);
    byId.set(s.id, s);
  }
  const days = new Map();
  const used = new Set();
  for (const e of entries) {
    if (!only(e, ['id', 'date', 'org', 'task', 'minutes', 'signoffId']) || !isId(e.id) || ids.has(e.id)) bad('An entry has a bad or repeated id or unknown fields.');
    if (!isDate(e.date)) bad('An entry has a date that does not exist.');
    if (!isName(e.org) || !isText(e.task, MAX_TASK)) bad('An entry has a bad organization or description.');
    if (!int(e.minutes, DAY_MINUTES)) bad('An entry has a bad length of time.');
    if (e.signoffId !== null && byId.get(e.signoffId)?.org !== e.org) bad('An entry has a sign-off that does not match it.');
    days.set(e.date, (days.get(e.date) ?? 0) + e.minutes);
    if (days.get(e.date) > DAY_MINUTES) bad('A day has more than 24 hours.');
    ids.add(e.id);
    used.add(e.signoffId);
  }
  if (signoffs.some((s) => !used.has(s.id))) bad('A sign-off does not belong to any entry.');
  return data;
}

// Made-up people and places.
export function sampleData(today, newId) {
  const state = emptyState();
  state.student = { name: 'Sam Sample', goalMinutes: 40 * 60 };
  const ago = (n) => new Date(Date.parse(`${today}T00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
  const food = 'Pretend Pantry (sample)';
  const park = 'Imaginary Park Club (sample)';
  for (const [days, org, task, minutes] of [
    [20, food, 'Sorted donated cans', 180], [13, food, 'Packed hampers', 150], [8, park, 'Picked up litter on the trail', 120],
    [2, park, 'Planted spring bulbs', 90],
  ]) addEntry(state, { date: ago(days), org, task, minutes }, newId);
  signOff(state, { org: food, seen: state.entries.slice(0, 2), name: 'Pat Example', role: 'Volunteer coordinator', confirmed: true, signature: null },
    new Date(`${ago(12)}T12:00Z`), newId);
  return state;
}
