// The entry form: one engine draws every kind of record from its field list in core/kinds.js.
import { S, reload } from '../state.js';
import { repo } from '../data/repo.js';
import { KINDS, visibleFields, dataFields, labelOf, prepareRow, keepForNext } from '../core/kinds.js';
import { esc, n, naira, count, todayStr, yesterdayStr, moneyInput, friendlyError } from '../core/format.js';
import { $, openSheet, closeSheet, onSheetClose, sheetHead, toast, formError } from './dom.js';
import { art } from './parts.js';
import { on } from './actions.js';

onSheetClose(() => { S.form = null; });

// ---- remembered prices: the last price used for each kind (and each goat event / feed type)
const memKey = (kind, field, v) => { const by = KINDS[kind].rememberBy; return `gg-last:${kind}:${by ? (v[by] || '') + ':' : ''}${field}`; };
const memGet = (key) => { try { return localStorage.getItem(key) || ''; } catch (e) { return ''; } };
const memSet = (key, val) => { try { localStorage.setItem(key, String(val)); } catch (e) { /* storage blocked */ } };
function fillRemembered(F) {
  F.remembered = {};
  for (const f of visibleFields(F.kind, F.values)) {
    if (f.type !== 'money' || (F.values[f.key] !== '' && F.values[f.key] != null)) continue;
    const last = memGet(memKey(F.kind, f.key, F.values));
    if (last) { F.values[f.key] = last; F.remembered[f.key] = true; }
  }
}

export function openForm(kind, row = null, keep = null) {
  const k = KINDS[kind], values = {};
  dataFields(kind).forEach((f) => { values[f.key] = row ? row[f.key] ?? '' : ''; });
  if (!row) {
    k.fields.filter((f) => f.type === 'date').forEach((f) => (values[f.key] = todayStr()));
    Object.assign(values, k.defaults || {});
    const active = S.farm.activeBatches();
    if (k.fields.some((f) => f.type === 'batch') && active.length === 1) values.batch_id = active[0].id;
    if (keep) Object.assign(values, keep);
  }
  openSheet(`${sheetHead(`${art(kind, 'h-art')} ${row ? 'Change: ' : ''}${esc(k.label)}`)}<form id="entryForm" novalidate></form>`);
  S.form = { kind, row, values, file: null, preview: null, removePhoto: false, remembered: {} };
  if (!row) fillRemembered(S.form);
  drawForm();
}

function fieldHtml(f, v, F) {
  const label = esc(labelOf(f, v)), val = v[f.key] ?? '';
  switch (f.type) {
    case 'info': return `<p class="info" data-live="${f.key}">${f.html(v)}</p>`;
    case 'total': return `<p class="total" data-live="${f.key}">${f.text}: <b>${naira(f.calc(v))}</b></p>`;
    case 'date': {
      const today = todayStr(), y = yesterdayStr();
      return `<div class="field"><span class="lbl">${label}</span><div class="quick">
        <button type="button" class="qchip ${val === today ? 'on' : ''}" data-date="${today}" data-for="${f.key}">Today</button>
        <button type="button" class="qchip ${val === y ? 'on' : ''}" data-date="${y}" data-for="${f.key}">Yesterday</button>
        <input type="date" name="${f.key}" value="${esc(val)}" max="${today}" aria-label="${label}"></div></div>`;
    }
    case 'int': case 'count': {
      const min = f.type === 'count' ? 0 : 1;
      return `<div class="field"><label class="lbl" for="f-${f.key}">${label}</label><div class="stepper">
        <button type="button" data-step="-1" data-min="${min}" data-for="${f.key}" aria-label="One less">−</button>
        <input id="f-${f.key}" type="number" name="${f.key}" value="${esc(val)}" inputmode="numeric" min="${min}" step="1" placeholder="0">
        <button type="button" data-step="1" data-min="${min}" data-for="${f.key}" aria-label="One more">+</button></div></div>`;
    }
    case 'money': return `<label>${label}<input type="text" name="${f.key}" value="${moneyInput(val)}" inputmode="decimal" placeholder="₦0" data-money>${F.remembered[f.key] ? '<small class="hint">Last price used. Change it if the price is different.</small>' : ''}</label>`;
    case 'text': return `<label>${label}<input type="text" name="${f.key}" value="${esc(val)}"></label>`;
    case 'textarea': return `<label>${label}<textarea name="${f.key}" rows="2">${esc(val)}</textarea></label>`;
    case 'select': return `<label>${label}<select name="${f.key}"><option value="">Choose…</option>${Object.entries(f.options).map(([k, t]) => `<option value="${esc(k)}" ${val === k ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
    case 'choice': return `<fieldset><legend>${label}</legend><div class="choices">${Object.entries(f.options).map(([k, t]) => `<label class="choice ${val === k ? 'on' : ''}"><input type="radio" name="${f.key}" value="${esc(k)}" ${val === k ? 'checked' : ''}>${esc(t)}</label>`).join('')}</div></fieldset>`;
    case 'batch': {
      const editingId = F.row && F.row.batch_id;
      const opts = S.farm.summaries().filter((s) => s.active || s.id === editingId).sort((a, b) => String(b.bought_on).localeCompare(String(a.bought_on)));
      if (!opts.length) return f.optional ? '' : '<p class="warn">No active chicken batches. Record “Bought chicks” first.</p>';
      return `<label>${label}<select name="${f.key}"><option value="">${f.optional ? 'Not for one batch' : 'Choose batch…'}</option>${opts.map((s) => `<option value="${esc(s.id)}" ${val === s.id ? 'selected' : ''}>${esc(s.code)} · ${count(s.alive)} alive</option>`).join('')}</select></label>`;
    }
    case 'photo': {
      const src = F.preview || (!F.removePhoto && val ? 'pending' : '');
      return `<div class="photo-f"><span class="lbl">${label}</span>
        <div class="photo-prev">${src ? `<img alt="Receipt" ${src !== 'pending' ? `src="${esc(src)}"` : ''} data-path="${esc(val)}"><button type="button" class="link" data-act="rmphoto">Remove photo</button>` : ''}</div>
        <div class="photo-btns"><label class="btn ghost">Take photo<input type="file" accept="image/*" capture="environment" data-photo hidden></label>
        <label class="btn ghost">From gallery<input type="file" accept="image/*" data-photo hidden></label></div></div>`;
    }
    default: return '';
  }
}

function updateLive(form, F) {
  for (const f of KINDS[F.kind].fields) {
    const el = form.querySelector(`[data-live="${f.key}"]`);
    if (!el) continue;
    if (f.type === 'info') el.innerHTML = f.html(F.values);
    if (f.type === 'total') el.innerHTML = `${f.text}: <b>${naira(f.calc(F.values))}</b>`;
  }
}

function drawForm() {
  const F = S.form, form = $('#entryForm');
  if (!F || !form) return;
  const v = F.values;
  form.innerHTML = visibleFields(F.kind, v).map((f) => fieldHtml(f, v, F)).join('') +
    `<div class="form-err" hidden></div><div class="form-actions"><button class="btn big" type="submit">${F.row ? 'Save changes' : 'Save'}</button>
    ${F.row ? '' : '<button class="btn big ghost" type="submit" data-again="1">Save &amp; record another</button>'}</div>`;
  const img = form.querySelector('.photo-prev img[data-path]');
  if (img && !img.getAttribute('src') && img.dataset.path) repo.receiptUrl(img.dataset.path).then((u) => { if (u) img.src = u; });

  form.onclick = (e) => {
    const st = e.target.closest('[data-step]');
    if (st) {
      const input = form.querySelector(`[name="${st.dataset.for}"]`);
      const next = Math.max(Number(st.dataset.min ?? 1), n(input.value) + Number(st.dataset.step));
      input.value = next; v[st.dataset.for] = String(next); updateLive(form, F); return;
    }
    const qd = e.target.closest('[data-date]');
    if (qd) {
      v[qd.dataset.for] = qd.dataset.date;
      form.querySelector(`[name="${qd.dataset.for}"]`).value = qd.dataset.date;
      form.querySelectorAll(`[data-for="${qd.dataset.for}"].qchip`).forEach((c) => c.classList.toggle('on', c === qd));
      updateLive(form, F);
    }
  };
  form.oninput = form.onchange = (e) => {
    const t = e.target;
    if (t.dataset.photo !== undefined && t.files && t.files[0]) {
      F.file = t.files[0]; F.removePhoto = false; F.preview = URL.createObjectURL(F.file); drawForm(); return;
    }
    if (!t.name) return;
    let val = t.value;
    if (t.dataset.money !== undefined) {
      const raw = val.replace(/[^\d.]/g, '');
      if (e.type === 'change' && raw) t.value = Number(raw).toLocaleString('en-NG');
      val = raw; delete F.remembered[t.name];
    }
    v[t.name] = val;
    if (t.type === 'date') form.querySelectorAll(`[data-for="${t.name}"].qchip`).forEach((c) => c.classList.toggle('on', c.dataset.date === val));
    if (t.type === 'radio') {
      // A different goat event or feed type has its own remembered price.
      const by = KINDS[F.kind].rememberBy;
      if (!F.row && by === t.name) { for (const f of dataFields(F.kind)) if (f.type === 'money') v[f.key] = ''; fillRemembered(F); }
      drawForm(); return;
    }
    updateLive(form, F);
  };
  form.onsubmit = submitForm;
}

async function submitForm(e) {
  e.preventDefault();
  const F = S.form, k = KINDS[F.kind], form = e.target;
  const again = !!(e.submitter && e.submitter.dataset.again);
  const { error, row } = prepareRow(F.kind, F.values, F.row, S.farm, todayStr());
  if (error) return formError(form, error);
  if (F.row && !F.row._pending && repo.mode === 'live' && (repo.status().offline || !navigator.onLine)) return formError(form, 'Changing an entry that was already sent needs signal. Try again when you are online.');
  const btns = form.querySelectorAll('[type=submit]'); btns.forEach((b) => (b.disabled = true));
  const btn = e.submitter || btns[0], oldText = btn.textContent;
  btn.textContent = F.file ? 'Saving photo…' : 'Saving…';
  try {
    const photo = F.file ? { file: F.file } : F.removePhoto ? { remove: true } : null;
    const { queued } = await repo.save(k.table, row, { old: F.row, photo });
    for (const f of k.fields) if (f.type === 'money' && row[f.key] != null) memSet(memKey(F.kind, f.key, row), row[f.key]);
    const kind = F.kind, wasEdit = !!F.row, keep = keepForNext(kind, row);
    closeSheet();
    await reload();
    const msg = queued ? 'Saved on this phone ✓ It will be sent when there is signal.' : wasEdit ? 'Changes saved ✓' : 'Saved ✓';
    if (again && !wasEdit) { openForm(kind, null, keep); toast(queued ? msg : 'Saved ✓ Record the next one.'); }
    else toast(msg);
  } catch (err) {
    btns.forEach((b) => (b.disabled = false)); btn.textContent = oldText;
    formError(form, friendlyError(err));
  }
}

on('new', (el) => { closeSheet(); openForm(el.dataset.kind); });
on('rmphoto', () => { if (!S.form) return; S.form.file = null; S.form.preview = null; S.form.removePhoto = true; drawForm(); });
