// DEMO backend: sample data kept on this phone only (used when config.js has no Supabase address).
// Same methods as supabase.js, so every screen works the same in demo and live.
import { TABLES } from '../core/farm.js';
import { canChange, staffChangeProblem } from '../core/rules.js';
import { uid } from '../core/format.js';
import { compressImage, blobToDataUrl } from './images.js';
import { seed, DEMO_USERS } from './demo-seed.js';

const KEY = 'grain-graze-demo-v4', WHO = 'grain-graze-demo-user';

export function DemoDB() {
  let store; try { store = JSON.parse(localStorage.getItem(KEY)); } catch (e) { store = null; }
  if (!store) store = seed();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { throw new Error('Demo storage is full. Tap "Reset demo".'); } };
  save();
  const person = (id) => store.users.find((u) => u.id === id) || null;
  let me = null; try { me = person(sessionStorage.getItem(WHO)); } catch (e) { /* private mode */ }
  let authCb = () => {};
  const mustChange = (row) => { if (!canChange(me, row)) throw new Error('This entry can no longer be changed (24-hour limit passed). Ask Aminu to correct it.'); };
  const mustOwn = () => { if (!me || me.role !== 'owner') throw new Error('Only an owner can change staff.'); };
  const log = (t, row, action, newData) => store.change_log.unshift({ table_name: t, row_id: row.id, action, old_data: { ...row }, new_data: newData || null, changed_by: me.id, changed_at: new Date().toISOString() });

  return {
    mode: 'demo',
    async session() { return me ? { user: me } : null; },
    userId: () => (me && me.id) || null,
    onAuth(cb) { authCb = cb; },
    async signIn(id) { me = person(id); try { sessionStorage.setItem(WHO, id); } catch (e) { /* private mode */ } authCb('SIGNED_IN'); },
    async signOut() { me = null; try { sessionStorage.removeItem(WHO); } catch (e) { /* private mode */ } authCb('SIGNED_OUT'); },
    async resetPassword() {}, async setPassword() {},
    async profile() { return me && person(me.id); },
    async profiles() { return store.users.map((u) => ({ ...u })); },
    demoUsers: () => DEMO_USERS,
    async loadAll() { const o = {}; TABLES.forEach((t) => (o[t] = [...store[t]].sort((a, b) => b.created_at.localeCompare(a.created_at)))); return o; },
    async insert(t, row) {
      if (t === 'chicken_batches' && store[t].some((b) => b.batch_code === row.batch_code)) throw new Error('duplicate key value violates unique constraint "chicken_batches_batch_code_key"');
      const r = { id: uid(), ...row, created_by: me.id, created_at: new Date().toISOString() };
      store[t].push(r); save(); return r;
    },
    async update(t, id, patch) {
      const r = store[t].find((x) => x.id === id); mustChange(r);
      const next = { ...r, ...patch, id: r.id, created_by: r.created_by, created_at: r.created_at, updated_at: new Date().toISOString() };
      log(t, r, 'edit', next); Object.assign(r, next); save(); return r;
    },
    async remove(t, id) {
      const r = store[t].find((x) => x.id === id); mustChange(r);
      log(t, r, 'delete'); store[t] = store[t].filter((x) => x.id !== id); save();
    },
    async changeLog(range) {
      if (!range) return store.change_log.slice(0, 200);
      return store.change_log.filter((l) => (!range.from || l.changed_at.slice(0, 10) >= range.from) && (!range.to || l.changed_at.slice(0, 10) <= range.to));
    },
    async receiptLinks() { return {}; }, // demo photos live on this phone only
    prepareImage: (file) => compressImage(file, 900, 0.6),
    async uploadReceipt(blob) { return blobToDataUrl(blob); },
    async receiptUrl(path) { return path || ''; },
    async updateProfile(id, patch) {
      mustOwn();
      const u = person(id), problem = staffChangeProblem(store.users, u, patch);
      if (problem) throw new Error(problem);
      Object.assign(u, patch); save(); return { ...u };
    },
    async staffAction(body) {
      mustOwn();
      if (body.action === 'create') {
        if (store.users.some((u) => u.email === body.email)) throw new Error('Someone already uses that email.');
        const u = { id: uid(), email: body.email, full_name: body.full_name, role: body.role, active: true, created_at: new Date().toISOString() };
        store.users.push(u); save(); return { user: u };
      }
      return { ok: true }; // set_password: nothing to store in the demo
    },
    reset() { localStorage.removeItem(KEY); location.reload(); },
  };
}
