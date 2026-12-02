import { ROLES } from '../auth/roles';
import { presetFor } from '../auth/permissions';

export const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
const toLocalInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** Initial form state for a new account, or from an existing one. */
export function formFrom(user) {
  if (!user) {
    return { name: '', email: '', password: '', role: ROLES.VOLUNTEER, permissions: presetFor(ROLES.VOLUNTEER), event_ids: [], access_expires_at: '', access_note: '' };
  }
  return {
    name: user.name, email: user.email, password: '', role: user.role,
    permissions: user.permissions ?? presetFor(user.role),
    event_ids: user.event_ids ?? [],
    access_expires_at: toLocalInput(user.access_expires_at),
    access_note: user.access_note ?? '',
  };
}

/** What the API takes: custom permissions only when they differ from the preset. */
export function payloadFrom(form, { editing, isSelf }) {
  const preset = presetFor(form.role);
  const out = {
    name: form.name.trim(),
    email: form.email.trim(),
    role: form.role,
    access_note: form.access_note.trim() || null,
  };
  if (form.password) out.password = form.password;
  if (!isSelf) {
    out.permissions = form.role === ROLES.SUPER_ADMIN || sameSet(form.permissions, preset) ? null : form.permissions;
    out.event_ids = form.event_ids.length ? form.event_ids : null;
    out.access_expires_at = form.access_expires_at ? new Date(form.access_expires_at).toISOString() : null;
  }
  if (editing && isSelf) delete out.role;
  return out;
}

