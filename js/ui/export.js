// "Export to Excel" (owners): pick dates, then download one .xlsx with a Summary, a sheet per record type,
// and the change history. Built on the phone from the records already loaded (works offline too, without photo links).
import { S } from '../state.js';
import { repo } from '../data/repo.js';
import { buildReport, receiptPaths } from '../core/report.js';
import { makeXlsx } from '../core/xlsx.js';
import { mondayOf, addDays } from '../core/calc.js';
import { todayStr, fmtDate } from '../core/format.js';
import { $, openSheet, closeSheet, sheetHead, toast, formError } from './dom.js';
import { on } from './actions.js';

const LINK_SECONDS = 7 * 24 * 60 * 60; // photo links work for 7 days

/** Quick picks: [label, from, to]. From "" = the very first record. */
function picks() {
  const t = todayStr(), y = t.slice(0, 4), m = t.slice(0, 7);
  const lastMonthEnd = addDays(m + '-01', -1);
  return [
    ['This week', mondayOf(t), t],
    ['This month', m + '-01', t],
    ['Last month', lastMonthEnd.slice(0, 7) + '-01', lastMonthEnd],
    ['This year', y + '-01-01', t],
    ['All time', '', t],
  ];
}

export const exportButton = () => '<button class="btn ghost small" data-act="export">Export to Excel</button>';

function openExport() {
  const t = todayStr(), [, from, to] = picks()[1];
  openSheet(`${sheetHead('Export to Excel')}
    <form id="exportForm" novalidate>
      <p class="muted">One Excel file: a summary, one sheet for each kind of record, and the change history. Receipt photo links work for 7 days.</p>
      <div class="quick picks">${picks().map(([label, f, tt], i) => `<button type="button" class="qchip ${i === 1 ? 'on' : ''}" data-from="${f}" data-to="${tt}">${label}</button>`).join('')}</div>
      <div class="two-dates">
        <label>From<input type="date" name="from" value="${from}" max="${t}"></label>
        <label>To<input type="date" name="to" value="${to}" max="${t}"></label>
      </div>
      <p class="note" id="exportWhat"></p>
      <div class="form-err" hidden></div>
      <div class="form-actions"><button class="btn big" type="submit">Download Excel file</button></div>
    </form>`);
  const form = $('#exportForm');
  const describe = () => {
    const f = form.from.value, tt = form.to.value;
    $('#exportWhat').textContent = `${f ? fmtDate(f) : 'From the first record'} to ${fmtDate(tt || t)}.`;
  };
  describe();
  form.onclick = (e) => {
    const b = e.target.closest('[data-from]');
    if (!b) return;
    form.from.value = b.dataset.from; form.to.value = b.dataset.to;
    form.querySelectorAll('.qchip').forEach((c) => c.classList.toggle('on', c === b)); describe();
  };
  form.oninput = () => { form.querySelectorAll('.qchip').forEach((c) => c.classList.remove('on')); describe(); };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const range = { from: form.from.value, to: form.to.value || t };
    if (range.from && range.from > range.to) return formError(form, '"From" must be on or before "To".');
    const btn = form.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = 'Making the file…';
    try {
      const [log, links] = await Promise.all([repo.changeLog(range), repo.receiptLinks(receiptPaths(S.farm, range), LINK_SECONDS)]);
      const sheets = buildReport({ farm: S.farm, people: S.people, log, range, links, meta: { at: new Date().toISOString(), by: S.profile.full_name || S.profile.email } });
      const blob = new Blob([makeXlsx(sheets)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const name = `Grain-Graze records ${range.from || 'start'} to ${range.to}.xlsx`;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
      closeSheet(); toast(`Downloaded ✓ ${name}`);
    } catch (err) {
      btn.disabled = false; btn.textContent = 'Download Excel file';
      formError(form, 'The file could not be made: ' + String(err.message || err));
    }
  };
}

on('export', openExport);
