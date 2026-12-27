import * as hrs from './hours.js';

const KEY = 'volunteer-hours';
const $ = (selector) => document.querySelector(selector);

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
const attrs = (node, values) => {
  for (const [name, value] of Object.entries(values)) node.setAttribute(name, value);
  return node;
};
const button = (text, label, focus, onclick, className = '') => {
  const b = attrs(el('button', { type: 'button', textContent: text, className, onclick }), { 'aria-label': label });
  b.dataset.focus = focus;
  return b;
};

let state = hrs.emptyState();
let damaged = null; // raw text of saved data we could not read; never overwritten by normal actions
let askedToPersist = false;

const today = () => hrs.localDate();
const newId = () => crypto.randomUUID?.() ?? [...crypto.getRandomValues(new Uint8Array(16))].map((n) => n.toString(16).padStart(2, '0')).join('');

function read() {
  const raw = localStorage.getItem(KEY);
  return raw === null ? hrs.emptyState() : hrs.parseData(raw);
}

function load() {
  try {
    state = read();
    damaged = null;
  } catch (error) {
    state = hrs.emptyState();
    try { damaged = localStorage.getItem(KEY) ?? ''; } catch { damaged = ''; }
    $('#damaged-why').textContent = error.message;
  }
  $('#damaged').hidden = damaged === null;
}

function write(next) {
  const text = JSON.stringify(next);
  hrs.parseData(text); // never save something we could not load again
  try {
    localStorage.setItem(KEY, text);
  } catch {
    throw new Error('NOT SAVED. This browser has no room or does not allow saving. Nothing was changed.');
  }
  state = next;
  if (!askedToPersist) {
    askedToPersist = true;
    navigator.storage?.persist?.().catch(() => {});
  }
}

// Every change starts from what is saved right now, so another open tab is never overwritten.
function commit(change) {
  if (damaged !== null) throw new Error('NOT SAVED. The saved data could not be read. See the warning at the top.');
  const next = read();
  const result = change(next);
  write(next);
  return result;
}

// ---- messages ----
let undoAction = null;
function say(message, undo = null, isError = false) {
  $('#status-text').textContent = message;
  $('#status').classList.toggle('error', isError);
  $('#status').classList.toggle('empty', !message);
  undoAction = undo;
  $('#undo').hidden = !undo;
}
function fail(error) {
  load();
  render();
  say(error.message, null, true);
}

$('#undo').onclick = () => {
  if (!undoAction) return;
  try {
    undoAction();
    render();
    say('Undone.');
  } catch (error) {
    fail(error);
  }
  $('.view:not([hidden]) h2').focus();
};

// ---- field errors ----
function clearErrors(form) {
  for (const node of form.querySelectorAll('[aria-invalid]')) node.removeAttribute('aria-invalid');
  for (const node of form.querySelectorAll('.field-error')) node.hidden = true;
}
function showErrors(form, errors) {
  clearErrors(form);
  for (const { field, message } of errors) {
    $(`#${field}`).setAttribute('aria-invalid', 'true');
    $(`#${field}-error`).textContent = message;
    $(`#${field}-error`).hidden = false;
  }
  $(`#${errors[0].field}`).focus();
  say('Not saved yet. Please fix the marked box.', null, true);
}

// ---- views ----
let current = 'log';
function show(name) {
  if (current === 'sign' && name !== 'sign') clearSigner();
  if (current !== name && name === 'sign') unticked.clear();
  current = name;
  for (const view of document.querySelectorAll('.view')) view.hidden = view.id !== `view-${name}`;
  for (const tab of document.querySelectorAll('nav button')) {
    if (tab.dataset.view === name) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  render();
  $(`#view-${name} h2`).focus();
}
for (const tab of document.querySelectorAll('nav button')) tab.onclick = () => show(tab.dataset.view);

const niceDate = (s) => new Date(`${s}T12:00`).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
const signedOn = (signoff) => niceDate(hrs.localDate(new Date(signoff.signedAt)));
const signoffOf = (entry) => state.signoffs.find((s) => s.id === entry.signoffId);
const statusOf = (entry) => {
  const s = signoffOf(entry);
  return s ? `Signed by ${s.name}, ${signedOn(s)}` : 'Not signed yet';
};

function entryItem(entry) {
  const name = `${niceDate(entry.date)}, ${entry.org}, ${entry.task}`;
  return el('li', { className: `card ${entry.signoffId ? 'done' : 'open'}` },
    el('h3', { textContent: entry.org }),
    el('p', { textContent: `${niceDate(entry.date)} · ${hrs.formatMinutes(entry.minutes)}` }),
    el('p', { textContent: entry.task }),
    el('p', { className: 'stamp', textContent: statusOf(entry) }),
    el('div', { className: 'row' },
      button('Edit', `Edit ${name}`, `edit:${entry.id}`, () => startEdit(entry.id)),
      button('Delete', `Delete ${name}`, `delete:${entry.id}`, () => remove(entry.id), 'quiet'),
    ),
  );
}

function remove(id) {
  let gone;
  try {
    gone = commit((s) => hrs.deleteEntry(s, id));
  } catch (error) {
    return fail(error);
  }
  if (editing?.id === id) resetLog();
  render();
  say('Entry deleted.', () => commit((s) => hrs.restoreEntry(s, gone)));
  $('#undo').focus();
}

let renderedOn = today();
function render() {
  const day = today();
  const date = $('#date');
  date.max = day;
  if (!editing && (!date.value || date.value === renderedOn)) date.value = day;
  renderedOn = day;
  const active = document.activeElement?.dataset?.focus;

  const { entries, student } = state;
  $('#orgs').replaceChildren(...hrs.orgNames(state).map((value) => el('option', { value })));
  $('#sample').hidden = damaged !== null || entries.length > 0 || student.name !== '' || student.goalMinutes !== null;
  $('#entry-list').replaceChildren(...hrs.newestFirst(entries).map(entryItem));

  const sum = hrs.totals(state);
  $('#total').textContent = hrs.formatMinutes(sum.all);
  $('#signed').textContent = hrs.formatMinutes(sum.signed);
  $('#goal-box').hidden = student.goalMinutes === null;
  if (student.goalMinutes !== null) {
    const left = student.goalMinutes - sum.all;
    $('#goal-text').textContent = `Goal: ${hrs.formatMinutes(sum.all)} of ${hrs.formatMinutes(student.goalMinutes)} logged. ${left > 0 ? `${hrs.formatMinutes(left)} to go.` : 'Goal reached.'}`;
    Object.assign($('#goal-bar'), { max: student.goalMinutes, value: Math.min(sum.all, student.goalMinutes) });
  }

  const warned = editing && state.entries.find((e) => e.id === editing.id);
  const signoff = warned && signoffOf(warned);
  $('#edit-warning').hidden = !signoff;
  $('#edit-warning').textContent = signoff ? `This entry is signed by ${signoff.name}. If you change it and save, the sign-off will be removed.` : '';
  if (signoff) $('#log-save').setAttribute('aria-describedby', 'edit-warning');
  else $('#log-save').removeAttribute('aria-describedby');

  if (!studentDirty) {
    $('#student-name').value = student.name;
    $('#goal').value = student.goalMinutes === null ? '' : student.goalMinutes / 60;
  }
  renderSign();
  renderRecord();

  if (active) {
    const target = document.querySelector(`.view:not([hidden]) [data-focus="${CSS.escape(active)}"]`);
    if (target) target.focus();
    else if (document.activeElement === document.body) $('.view:not([hidden]) h2').focus();
  }
}

// ---- log form ----
const logForm = $('#log-form');
const logFields = ['date', 'org', 'task', 'hours', 'minutes'];
let editing = null; // the entry as it was when Edit was pressed

function resetLog() {
  editing = null;
  logForm.reset();
  clearErrors(logForm);
  $('#date').value = today();
  $('#log-heading').textContent = 'Log hours';
  $('#log-save').textContent = 'Add entry';
  $('#cancel-edit').hidden = true;
}

function startEdit(id) {
  const entry = state.entries.find((e) => e.id === id);
  resetLog();
  editing = { ...entry };
  $('#date').value = entry.date;
  $('#org').value = entry.org;
  $('#task').value = entry.task;
  $('#hours').value = Math.floor(entry.minutes / 60);
  $('#minutes').value = entry.minutes % 60;
  $('#log-heading').textContent = 'Edit entry';
  $('#log-save').textContent = 'Save changes';
  $('#cancel-edit').hidden = false;
  say('');
  render();
  $('#date').focus();
}
$('#cancel-edit').onclick = () => {
  const { id } = editing;
  resetLog();
  render();
  say('Edit cancelled. Nothing was changed.');
  document.querySelector(`[data-focus="edit:${CSS.escape(id)}"]`)?.focus();
};

logForm.onsubmit = (event) => {
  event.preventDefault();
  const raw = Object.fromEntries(logFields.map((f) => [f, $(`#${f}`).value]));
  const { errors, value } = hrs.parseEntry(raw, today());
  if ($('#date').validity.badInput) errors.unshift({ field: 'date', message: 'Finish the date.' });
  if (errors.length) return showErrors(logForm, errors);
  let message;
  try {
    if (editing) {
      const { changed, unsigned } = commit((s) => hrs.updateEntry(s, editing, value));
      message = !changed ? 'Nothing was different, so nothing changed.' : `Entry saved.${unsigned ? ' Its sign-off was removed.' : ''}`;
    } else {
      commit((s) => hrs.addEntry(s, value, newId));
      message = `Added ${hrs.formatMinutes(value.minutes)}.`;
    }
  } catch (error) {
    if (error.field) return showErrors(logForm, [error]);
    return say(error.message, null, true);
  }
  resetLog();
  render();
  say(message);
  $('#log-heading').focus();
};

$('#load-sample').onclick = () => {
  try {
    commit((s) => {
      if (s.entries.length || s.student.name || s.student.goalMinutes !== null) throw new Error('There is already data here, so sample data was not added.');
      Object.assign(s, hrs.sampleData(today(), newId));
    });
  } catch (error) {
    return fail(error);
  }
  render();
  say('Sample data added. It is all made up.');
  $('#log-heading').focus();
};

// ---- sign off ----
const signForm = $('#sign-form');
const unticked = new Set();
let shown = []; // unsigned entries on screen, as the supervisor sees them

const ticked = () => shown.filter((e) => !unticked.has(e.id));
const showTicked = () => { $('#sign-total').textContent = hrs.formatMinutes(hrs.total(ticked())); };

function renderSign() {
  const open = hrs.byOrg(state).filter((o) => o.unsigned > 0);
  const select = $('#sign-org');
  const chosen = open.some((o) => o.org === select.value) ? select.value : open[0]?.org;
  select.replaceChildren(...open.map((o) => el('option', { value: o.org, textContent: o.org })));
  if (chosen) select.value = chosen;
  signForm.hidden = !open.length;
  $('#sign-empty').textContent = open.length ? '' : 'There are no unsigned hours. Add entries on the Log page first.';
  shown = open.find((o) => o.org === chosen)?.entries.filter((e) => !e.signoffId).map((e) => ({ ...e })) ?? [];
  $('#sign-list').replaceChildren(...shown.map((entry) => {
    const box = el('input', { type: 'checkbox', checked: !unticked.has(entry.id) });
    box.dataset.focus = `tick:${entry.id}`;
    box.onchange = () => {
      if (box.checked) unticked.delete(entry.id);
      else unticked.add(entry.id);
      showTicked();
    };
    return el('li', {}, el('label', { className: 'check' }, box, el('span', { textContent: `${niceDate(entry.date)} · ${hrs.formatMinutes(entry.minutes)} · ${entry.task}` })));
  }));
  showTicked();
}

const canvas = $('#pad');
const ink = canvas.getContext('2d');
let drawn = false;
let pointer = null;
function clearPad() {
  drawn = false;
  pointer = null;
  ink.fillStyle = '#fff';
  ink.fillRect(0, 0, canvas.width, canvas.height);
}
const point = (event) => {
  const box = canvas.getBoundingClientRect();
  return [
    (event.clientX - box.left - canvas.clientLeft) * (canvas.width / canvas.clientWidth),
    (event.clientY - box.top - canvas.clientTop) * (canvas.height / canvas.clientHeight),
  ];
};
function stroke(event) {
  ink.lineTo(...point(event));
  ink.stroke();
  drawn = true;
}
canvas.onpointerdown = (event) => {
  if (pointer !== null || event.button !== 0) return;
  pointer = event.pointerId;
  canvas.setPointerCapture(pointer);
  Object.assign(ink, { strokeStyle: '#000', lineWidth: 4, lineCap: 'round', lineJoin: 'round' });
  ink.beginPath();
  ink.moveTo(...point(event));
  stroke(event);
};
canvas.onpointermove = (event) => { if (event.pointerId === pointer) stroke(event); };
canvas.onpointerup = canvas.onpointercancel = (event) => { if (event.pointerId === pointer) pointer = null; };
$('#pad-clear').onclick = clearPad;

function clearSigner() {
  $('#signer-name').value = '';
  $('#signer-role').value = '';
  $('#confirm-hours').checked = false;
  clearPad();
  clearErrors(signForm);
}
clearPad();

$('#sign-org').onchange = () => {
  unticked.clear();
  clearSigner();
  renderSign();
};

signForm.onsubmit = (event) => {
  event.preventDefault();
  const request = {
    org: $('#sign-org').value,
    seen: ticked(),
    name: $('#signer-name').value,
    role: $('#signer-role').value,
    confirmed: $('#confirm-hours').checked,
    signature: drawn ? canvas.toDataURL('image/png') : null,
  };
  let signoff;
  try {
    signoff = commit((s) => hrs.signOff(s, request, new Date(), newId));
  } catch (error) {
    if (error.errors) return showErrors(signForm, error.errors);
    say(error.message, null, true);
    load();
    render();
    return;
  }
  clearSigner();
  unticked.clear();
  render();
  say(`Signed off ${hrs.formatMinutes(hrs.total(request.seen))} for ${signoff.org}. Thank you. Please hand the device back.`);
  $('#view-sign h2').focus();
};

// ---- record ----
let studentDirty = false;
const studentForm = $('#student-form');
studentForm.oninput = () => { studentDirty = true; };
function saveStudent() {
  const { errors, value } = hrs.parseStudent({ name: $('#student-name').value, goal: $('#goal').value });
  if (errors.length) {
    showErrors(studentForm, errors);
    return false;
  }
  try {
    commit((s) => { s.student = value; });
  } catch (error) {
    say(error.message, null, true);
    return false;
  }
  clearErrors(studentForm);
  studentDirty = false;
  render();
  say('Name and goal saved.');
  return true;
}
studentForm.onsubmit = (event) => {
  event.preventDefault();
  saveStudent();
};

// The roles keep table meaning when small screens lay the rows out as blocks.
function table(caption, headers, rows, foot) {
  const row = (cells) => attrs(el('tr', {}, ...cells), { role: 'row' });
  const cell = (text, i) => {
    const td = attrs(el('td', { textContent: text }), { role: 'cell' });
    td.dataset.label = headers[i];
    return td;
  };
  return attrs(el('table', {},
    el('caption', { textContent: caption }),
    attrs(el('thead', {}, row(headers.map((h) => attrs(el('th', { textContent: h, scope: 'col' }), { role: 'columnheader' })))), { role: 'rowgroup' }),
    attrs(el('tbody', {}, ...rows.map((cells) => row(cells.map(cell)))), { role: 'rowgroup' }),
  ), { role: 'table' });
}

function renderRecord() {
  const { student, signoffs } = state;
  const sum = hrs.totals(state);
  const orgs = hrs.byOrg(state);
  const line = (label) => el('p', { className: 'ink-line', textContent: `${label}:` });
  const parts = [
    el('h3', { textContent: 'Volunteer hours record' }),
    el('p', { textContent: `Student: ${student.name || '______________________'}` }),
    el('p', { id: 'print-date', textContent: `Printed: ${niceDate(today())}` }),
    ...[['Total', sum.all], ['Signed', sum.signed], ['Not signed', sum.unsigned]]
      .map(([label, minutes]) => el('p', { className: 'subtotal', textContent: `${label}: ${hrs.formatMinutes(minutes)}` })),
    el('p', { textContent: student.goalMinutes === null ? '' : `Goal: ${hrs.formatMinutes(student.goalMinutes)}` }),
    el('p', { className: 'note', textContent: 'Sign-offs were typed or drawn on the student’s own device. Contact the organization to confirm them.' }),
  ];
  if (!orgs.length) parts.push(el('p', { textContent: 'No hours logged yet.' }));
  for (const { org, entries, minutes, unsigned } of orgs) {
    parts.push(
      table(org, ['Date', 'What was done', 'Time', 'Sign-off'],
        entries.map((e) => [niceDate(e.date), e.task, hrs.formatMinutes(e.minutes), statusOf(e)])),
      el('p', { className: 'subtotal', textContent: `Subtotal for ${org}: ${hrs.formatMinutes(minutes)}` }),
    );
    if (unsigned) {
      parts.push(el('div', { className: 'ink-block' },
        el('p', { textContent: `To sign by hand: ${hrs.formatMinutes(unsigned)} not yet signed for ${org}.` }),
        line('Name'), line('Role'), line('Signature'), line('Date'),
      ));
    }
  }
  if (signoffs.length) {
    parts.push(el('h4', { textContent: 'Sign-offs' }), el('ul', { className: 'signoffs' }, ...signoffs.map((s) => {
      const hours = hrs.formatMinutes(hrs.total(state.entries.filter((e) => e.signoffId === s.id)));
      const item = el('li', {}, el('p', { textContent: `${s.name}, ${s.role}, ${s.org}. Signed ${signedOn(s)} for ${hours}.` }));
      if (s.signature) item.append(el('img', { src: s.signature, alt: `Drawn signature of ${s.name}` }));
      return item;
    })));
  }
  $('#record').replaceChildren(...parts);
}
$('#print').onclick = () => { if (!studentDirty || saveStudent()) print(); };
addEventListener('beforeprint', () => render());

// ---- files ----
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

$('#save-backup').onclick = () => {
  if (damaged !== null) return say('No backup made. The saved data could not be read. Press “Download the saved data” at the top instead.', null, true);
  download(`volunteer-hours-backup-${today()}.json`, JSON.stringify(state, null, 2), 'application/json');
  say('Backup file made. Look in your downloads, and keep a copy somewhere safe.');
};
$('#save-backup-damaged').onclick = () => download(`volunteer-hours-damaged-data-${today()}.txt`, damaged, 'text/plain');

let pending = null;
const count = (data) => `${data.entries.length} entries and ${data.signoffs.length} sign-offs`;
function closeRestore() {
  pending = null;
  $('#confirm').hidden = true;
  $('#restore').value = '';
}

$('#restore').onchange = async () => {
  const [file] = $('#restore').files;
  if (!file) return;
  pending = null;
  $('#confirm').hidden = true;
  try {
    if (file.size > hrs.MAX_BYTES) throw new Error('The file is too big.');
    pending = hrs.parseData(await file.text());
  } catch (error) {
    closeRestore();
    say(`That file was not restored. ${error.message} Nothing was changed.`, null, true);
    return;
  }
  say('');
  $('#confirm-text').textContent = `This will replace ${damaged === null ? `what is on this device now (${count(state)})` : 'the saved data that could not be read'} with ${count(pending)} from the file.`;
  $('#confirm').hidden = false;
  $('#confirm-yes').focus();
};
$('#confirm-no').onclick = () => {
  closeRestore();
  say('Restore cancelled. Nothing was changed.');
  $('#restore').focus();
};
function replaced() {
  load();
  resetLog();
  studentDirty = false;
  unticked.clear();
  clearSigner();
  render();
}
$('#confirm-yes').onclick = () => {
  if (!pending) return;
  let previous;
  try {
    previous = localStorage.getItem(KEY);
    write(pending);
  } catch (error) {
    say(error.message, null, true);
    return;
  }
  const restored = localStorage.getItem(KEY);
  const wasDamaged = damaged !== null;
  closeRestore();
  replaced();
  say('Backup restored.', wasDamaged ? null : () => {
    if (localStorage.getItem(KEY) !== restored) throw new Error('Cannot undo: there have been changes since the restore.');
    if (previous === null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, previous);
    replaced();
  });
  $('#view-backup h2').focus();
};

addEventListener('storage', (event) => {
  if (event.key !== KEY && event.key !== null) return;
  $('#confirm-hours').checked = false; // the list may have changed under the supervisor
  load();
  render();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && renderedOn !== today()) render(); // redraw only for a new day, so typing is not lost
});

load();
render();
navigator.serviceWorker?.register('./sw.js').catch(() => {});
