// Shared screen state and the hooks that let modules ask for a redraw without importing each other.
import { makeFarm } from './core/farm.js';
import { thisMonth } from './core/format.js';

export const S = {
  profile: null,          // signed-in person (from the profiles table)
  people: {},             // id -> profile, for "by Bashir"
  farm: makeFarm(null),   // records + derived numbers (see core/farm.js)
  loaded: false,
  fromCache: false,       // true = showing records saved on this phone (no signal)
  period: thisMonth(),    // owner dashboard period: "" | "YYYY-MM" | "W:YYYY-MM-DD"
  tab: 'overview',        // owner dashboard tab
  entryFilter: { who: '', kind: '' },
  trackBatch: '',         // batch chosen in "Track a batch" (Chickens tab)
  herd: 'goats',          // 'goats' | 'sheep': the switch on the Goats & Sheep tab
  form: null,             // the open entry form, see ui/form.js
  installEvt: null,       // Android "install app" prompt, when offered
};

const hooks = { render: () => {}, reload: async () => {} };
export const setHooks = (h) => Object.assign(hooks, h);
/** Redraw the current screen from S. */
export const render = () => hooks.render();
/** Fetch records again (or re-read the offline copy) and redraw. */
export const reload = () => hooks.reload();
