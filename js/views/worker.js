// Record screens (workers, and owners in "Record view").
import { S } from '../state.js';
import { allEntries } from '../core/kinds.js';
import { isOwner } from '../core/rules.js';
import { esc, count, todayStr, ymd } from '../core/format.js';
import { app } from '../ui/dom.js';
import { header, entryList, recordGrid, ILLUS, accountFooter, genderLine } from '../ui/parts.js';

export function renderWorker() {
  const entries = allEntries(S.farm);
  const today = todayStr();
  const mineToday = entries.filter((e) => e.row.created_by === S.profile.id && ymd(new Date(e.row.created_at)) === today).length;
  app().innerHTML = `${header()}<main class="wrap">
    <section class="hero"><div><h1 class="hello">Hello ${esc(S.profile.full_name || '')}</h1><p class="muted">${mineToday ? `You've recorded ${mineToday} thing${mineToday > 1 ? 's' : ''} today.` : 'Nothing recorded yet today.'}</p></div></section>
    <div class="stats3">
      <div class="stat a-chickens">${ILLUS('chicken')}<div><span>Chickens alive</span><b>${count(S.farm.chickensAlive())}</b></div></div>
      <div class="stat a-goats">${ILLUS('goat')}<div><span>Goats alive now</span><b>${count(S.farm.goatsNow())}</b><small>${genderLine(S.farm.goatGenders())}</small></div></div>
      <div class="stat a-sheep">${ILLUS('sheep')}<div><span>Sheep alive now</span><b>${count(S.farm.sheepNow())}</b><small>${genderLine(S.farm.sheepGenders())}</small></div></div>
    </div>
    <h2 class="sec">What do you want to record?</h2>
    ${recordGrid()}
    <h2 class="sec">Recent entries <small>${isOwner(S.profile) ? 'As an owner you can change any entry. Tap Dashboard (top) for reports.' : 'You can change your own entries for 24 hours'}</small></h2>
    <div class="card flush">${entryList(entries.slice(0, 15))}</div>
    ${accountFooter()}
  </main>`;
}
