// Pop-up sheets for one entry, one batch, and the "record something" chooser.
import { S, reload } from '../state.js';
import { repo } from '../data/repo.js';
import { KINDS, KIND_BY_TABLE, dataFields, labelOf } from '../core/kinds.js';
import { canChange, isOwner } from '../core/rules.js';
import { esc, naira, count, fmtDate, fmtWhen, friendlyError } from '../core/format.js';
import { openSheet, closeSheet, sheetHead, toast, ask } from './dom.js';
import { art, ILLUS, who, recordGrid } from './parts.js';
import { openForm } from './form.js';
import { batchReport } from './batch.js';
import { bindChartTips } from './chart.js';
import { on } from './actions.js';

function fieldValue(f, r) {
  const v = r[f.key];
  if (f.type === 'date') return fmtDate(v);
  if (f.type === 'money') return naira(v);
  if (f.type === 'int') return count(v);
  if (f.type === 'batch') return S.farm.batchName(v);
  if (f.options) return f.options[v] || v;
  return v;
}

export async function openEntry(table, id) {
  const kind = KIND_BY_TABLE[table], k = KINDS[kind], r = S.farm.find(table, id);
  if (!r) return;
  const d = k.describe(r, S.farm);
  const rows = dataFields(kind).filter((f) => f.type !== 'photo' && (!f.showIf || f.showIf(r)) && r[f.key] !== null && r[f.key] !== '' && r[f.key] !== undefined)
    .map((f) => `<tr><th>${esc(labelOf(f, r))}</th><td>${esc(fieldValue(f, r))}</td></tr>`).join('');
  const editable = canChange(S.profile, r);
  const state = r._error ? `<p class="form-err">Not sent: ${esc(r._error)} Change it and save again, or delete it.</p>`
    : r._pending ? '<p class="note">Waiting to send. It will go automatically when there is signal.</p>' : '';
  const lockedNote = isOwner(S.profile) ? '' : 'More than 24 hours old — only Aminu can change it now.';
  const s = openSheet(`${sheetHead(`${art(kind, 'h-art')} ${esc(d.title)}`)}${state}
    ${d.amount ? `<p class="big-amt ${d.dir}">${d.dir === 'in' ? 'Received' : 'Paid'} ${naira(d.amount)}</p>` : ''}
    <table class="kv">${rows}<tr><th>Recorded by</th><td>${esc(who(r.created_by))}, ${fmtWhen(r.created_at)}</td></tr>${r.updated_at ? `<tr><th>Last changed</th><td>${fmtWhen(r.updated_at)}</td></tr>` : ''}</table>
    ${r.receipt_path ? '<div class="receipt-view"><p class="muted">Loading receipt…</p></div>' : '<p class="muted">No receipt photo.</p>'}
    ${kind === 'batch' && !r._pending ? `<button class="btn ghost" data-act="batch" data-id="${esc(r.id)}">See this batch's sales &amp; deaths</button>` : ''}
    <div class="sheet-actions">${editable ? `<button class="btn" data-act="edit" data-table="${table}" data-id="${esc(id)}">Change</button><button class="btn danger" data-act="del" data-table="${table}" data-id="${esc(id)}">Delete</button>` : `<p class="muted small">${lockedNote}</p>`}</div>`);
  if (r.receipt_path) {
    const url = await repo.receiptUrl(r.receipt_path);
    const box = s.querySelector('.receipt-view');
    if (box) box.innerHTML = url ? `<a href="${esc(url)}" target="_blank" rel="noopener"><img src="${esc(url)}" alt="Receipt photo"></a><small class="muted">Tap the photo to open full size</small>` : '<p class="muted">Receipt could not be loaded.</p>';
  }
}

export function openBatch(id) {
  const b = S.farm.batch(id); if (!b) return;
  openSheet(`${sheetHead(`${ILLUS('chicken', 'h-art')} Batch ${esc(b.batch_code)}`)}${batchReport(id)}`, 'wide');
  bindChartTips(document.querySelector('.sheet'));
}

async function deleteEntry(table, id) {
  const k = KINDS[KIND_BY_TABLE[table]], r = S.farm.find(table, id);
  if (!r) return;
  if (table === 'chicken_batches' && S.farm.batchInUse(id))
    return toast('This batch has sales, deaths, feed or spending linked to it. Change or delete those first.', true);
  const msg = r._pending ? `Delete “${k.describe(r, S.farm).title}”? It has not been sent yet, so it will be gone for good.` : `Delete “${k.describe(r, S.farm).title}”? A copy is kept in the change history.`;
  if (!(await ask(msg, 'Delete'))) return;
  try { await repo.remove(table, r); closeSheet(); toast('Deleted'); await reload(); } catch (e) { toast(friendlyError(e), true); }
}

on('open', (el) => openEntry(el.dataset.table, el.dataset.id));
on('batch', (el) => openBatch(el.dataset.id));
on('chooser', () => openSheet(`${sheetHead('Record something')}${recordGrid()}`));
on('close', () => closeSheet());
on('edit', (el) => { const r = S.farm.find(el.dataset.table, el.dataset.id); closeSheet(); if (r) openForm(KIND_BY_TABLE[el.dataset.table], r); });
on('del', (el) => deleteEntry(el.dataset.table, el.dataset.id));
