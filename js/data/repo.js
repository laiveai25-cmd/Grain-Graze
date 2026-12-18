// THE ONE DATA DOOR the screens use. Wraps the backend (live Supabase or demo) and adds:
//   • offline saving: new entries made with no signal go to the outbox (IndexedDB) and are sent later
//   • offline opening: the last records loaded are kept on the phone and shown when there is no signal
// Screens never call the backend directly.
import { LiveDB, isOffline, isAlreadySaved } from './supabase.js';
import { DemoDB } from './demo.js';
import { kv, outboxStore } from './idb.js';
import { emptyData, TABLES } from '../core/farm.js';
import { uid, friendlyError } from '../core/format.js';

const cfg = globalThis.GRAIN_GRAZE_CONFIG || {};
export const backend = cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY ? LiveDB(cfg) : DemoDB();
const live = backend.mode === 'live';
const PHOTO_PREFIX = 'pending-photo:';

const listeners = new Set();
const status = { pending: 0, failed: 0, syncing: false, offline: false, cachedAt: null };
const emit = () => listeners.forEach((fn) => { try { fn({ ...status }); } catch (e) { console.error(e); } });

let server = emptyData();   // records as the server last gave them
let outbox = [];            // this person's unsent entries
let flushing = null;

const snapKey = (userId) => `snapshot:${userId}`;
const mine = (item) => item.by === backend.userId();

async function readOutbox() {
  if (!live) { outbox = []; return; }
  try { outbox = (await outboxStore.all()).filter(mine).sort((a, b) => a.queued_at.localeCompare(b.queued_at)); }
  catch (e) { outbox = []; }
  status.pending = outbox.length; status.failed = outbox.filter((x) => x.error).length;
}

/** Records to show: server records plus unsent ones (marked _pending, and _error if sending failed). */
export function records() {
  const out = {};
  for (const t of TABLES) out[t] = [...(server[t] || [])];
  for (const item of outbox) out[item.table].unshift({ ...item.row, created_by: item.by, created_at: item.queued_at, _pending: true, _error: item.error || '' });
  return out;
}

export const repo = {
  mode: backend.mode,
  backend,
  status: () => ({ ...status }),
  onStatus(fn) { listeners.add(fn); return () => listeners.delete(fn); },

  /**
   * Load profile, staff and records. With no signal (live mode), falls back to what this phone saved last time.
   * Returns { profile, people, data, fromCache }.
   */
  async load() {
    try {
      const profile = await backend.profile();
      if (!profile || !profile.role || profile.active === false) return { profile, people: [], data: emptyData(), fromCache: false };
      const [data, people] = await Promise.all([backend.loadAll(), backend.profiles()]);
      server = data; status.offline = false; status.cachedAt = null;
      if (live) kv.set(snapKey(profile.id), { profile, people, data, at: new Date().toISOString() }).catch(() => {});
      await readOutbox(); emit();
      return { profile, people, data: records(), fromCache: false };
    } catch (e) {
      if (!live || !isOffline(e) || !backend.userId()) throw e;
      const snap = await kv.get(snapKey(backend.userId())).catch(() => null);
      if (!snap) throw e;
      server = snap.data; status.offline = true; status.cachedAt = snap.at;
      await readOutbox(); emit();
      return { profile: snap.profile, people: snap.people, data: records(), fromCache: true };
    }
  },

  /**
   * Save a new entry or a change. `row` has already passed kinds.prepareRow().
   * photo: { file } to add/replace, { remove: true } to clear, or null. Returns { queued } (true = waiting to send).
   */
  async save(table, row, { old = null, photo = null } = {}) {
    const blob = photo && photo.file ? await backend.prepareImage(photo.file) : null;
    if (photo && photo.remove) row.receipt_path = null;

    if (old && old._pending) {               // change an entry that hasn't been sent yet
      const item = outbox.find((x) => x.id === old.id);
      if (!item) throw new Error('That entry was just sent. Open it again to change it.');
      item.row = { ...item.row, ...row, id: item.id };
      if (blob) { item.photo = blob; item.row.receipt_path = PHOTO_PREFIX + item.id; }
      if (photo && photo.remove) { item.photo = null; item.row.receipt_path = null; }
      item.error = ''; await outboxStore.put(item); await readOutbox(); emit();
      repo.flush();
      return { queued: true };
    }

    if (old) {                               // change an entry already on the server: needs signal
      if (blob) row.receipt_path = await backend.uploadReceipt(blob);
      await backend.update(table, old.id, row);
      return { queued: false };
    }

    const id = uid();
    try {
      const full = { ...row, id };
      if (blob) full.receipt_path = await backend.uploadReceipt(blob);
      await backend.insert(table, full);
      return { queued: false };
    } catch (e) {
      if (!live || !isOffline(e)) throw e;
      const item = { id, table, by: backend.userId(), queued_at: new Date().toISOString(), row: { ...row, id }, photo: blob, error: '' };
      if (blob) item.row.receipt_path = PHOTO_PREFIX + id;
      await outboxStore.put(item); await readOutbox(); emit();
      return { queued: true };
    }
  },

  async remove(table, row) {
    if (row._pending) { await outboxStore.del(row.id); await readOutbox(); emit(); return; }
    await backend.remove(table, row.id);
  },

  /** Send waiting entries, oldest first. Safe to call often: only one run at a time. Returns how many were sent. */
  flush() {
    if (!live || flushing) return flushing || Promise.resolve(0);
    flushing = (async () => {
      await readOutbox();
      if (!outbox.length) return 0;
      status.syncing = true; emit();
      let sent = 0;
      for (const item of [...outbox]) {
        try {
          const row = { ...item.row };
          if (item.photo && String(row.receipt_path || '').startsWith(PHOTO_PREFIX)) {
            row.receipt_path = await backend.uploadReceipt(item.photo);
            item.row.receipt_path = row.receipt_path; item.photo = null;
            await outboxStore.put(item); // don't upload the same photo twice if the next step fails
          }
          try { await backend.insert(item.table, row); } catch (e) { if (!isAlreadySaved(e)) throw e; }
          await outboxStore.del(item.id); sent++;
        } catch (e) {
          if (isOffline(e)) break;
          item.error = friendlyError(e); await outboxStore.put(item);
        }
      }
      await readOutbox();
      status.syncing = false; if (sent) status.offline = false;
      emit();
      return sent;
    })().finally(() => { flushing = null; });
    return flushing;
  },

  async receiptUrl(path) {
    if (String(path || '').startsWith(PHOTO_PREFIX)) {
      const item = outbox.find((x) => x.id === path.slice(PHOTO_PREFIX.length));
      return item && item.photo ? URL.createObjectURL(item.photo) : '';
    }
    return backend.receiptUrl(path);
  },
  changeLog: (range) => backend.changeLog(range),
  /** Receipt links for the Excel export. With no signal, none (the export still works). */
  async receiptLinks(paths, seconds) { try { return await backend.receiptLinks(paths, seconds); } catch (e) { return {}; } },
};
