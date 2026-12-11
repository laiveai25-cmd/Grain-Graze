// One click/change listener for the whole app. Modules register what a data-act="name" button does:
//   on('new', (el, event) => ...)
// This replaces one giant switch statement, so a new screen adds its own actions in its own file.
const clicks = new Map(), changes = new Map();
export const on = (name, fn) => { clicks.set(name, fn); };
export const onChange = (name, fn) => { changes.set(name, fn); };

export function startActions() {
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || el.tagName === 'SELECT') return;
    const fn = clicks.get(el.dataset.act);
    if (fn) Promise.resolve(fn(el, e)).catch((err) => console.error(err));
  });
  document.addEventListener('change', (e) => {
    const el = e.target;
    const fn = el.dataset && changes.get(el.dataset.act);
    if (fn) fn(el, e);
  });
}
