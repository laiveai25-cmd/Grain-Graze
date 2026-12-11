// Who may do what. The database enforces the same rules (supabase/migrations); these copies only decide
// which buttons to show, so a change here must be matched by a migration.
export const EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;
export const ROLES = { owner: 'Owner', worker: 'Worker' };

/** Active owner or worker. Removed staff (active = false) and new logins with no role get no access. */
export const hasAccess = (p) => !!(p && p.active !== false && (p.role === 'owner' || p.role === 'worker'));
export const isOwner = (p) => hasAccess(p) && p.role === 'owner';

/** Owners can change anything. Workers can change their own entries for 24 hours. Unsent entries: their maker. */
export function canChange(profile, row, now = Date.now()) {
  if (!hasAccess(profile) || !row) return false;
  if (row._pending) return row.created_by === profile.id;
  if (profile.role === 'owner') return true;
  return row.created_by === profile.id && now - new Date(row.created_at).getTime() < EDIT_WINDOW_MS;
}

/** An owner can't remove or demote the last active owner (stops the farm locking itself out). */
export function staffChangeProblem(people, target, patch) {
  const owners = people.filter((p) => p.role === 'owner' && p.active !== false);
  const losesOwner = target.role === 'owner' && target.active !== false && (patch.active === false || (patch.role && patch.role !== 'owner'));
  if (losesOwner && owners.length <= 1) return 'There must always be at least one owner.';
  return '';
}
