import api from '../../axios-instance';

/**
 * Attendee-facing My Event (GDG Kolachi profile) endpoints. Authorised by the
 * signed token in the personal link, which email + password sign-in also hands out.
 */
export const myEventApi = {
  get: (token) => api.get(`/public/me/${encodeURIComponent(token)}`).then((res) => res.data),
  login: ({ email, password }) => api.post('/public/me/login', { email, password }).then((res) => res.data),
  forgotPassword: (email) => api.post('/public/me/forgot-password', { email }).then((res) => res.data),
  resetPassword: ({ token, password }) =>
    api.post('/public/me/reset-password', { token, password }).then((res) => res.data),
  setPassword: (token, { password, currentPassword }) =>
    api
      .post(`/public/me/${encodeURIComponent(token)}/password`, {
        password,
        ...(currentPassword ? { current_password: currentPassword } : {}),
      })
      .then((res) => res.data),
  markOnboarded: (token) => api.post(`/public/me/${encodeURIComponent(token)}/onboarded`).then((res) => res.data),
  station: (code) => api.get(`/public/stations/${encodeURIComponent(code)}`).then((res) => res.data),
  scanStation: (token, code, clientScanId, answers) =>
    api
      .post(`/public/me/${encodeURIComponent(token)}/stations/${encodeURIComponent(code)}/scan`, {
        client_scan_id: clientScanId,
        ...(answers ? { answers } : {}),
      })
      .then((res) => res.data),
  /** Form stations: this attendee's earlier responses, newest first. */
  stationResponses: (token, code) =>
    api
      .get(`/public/me/${encodeURIComponent(token)}/stations/${encodeURIComponent(code)}/responses`)
      .then((res) => res.data),
  updateResponse: (token, responseId, answers) =>
    api
      .post(`/public/me/${encodeURIComponent(token)}/responses/${encodeURIComponent(responseId)}`, { answers })
      .then((res) => res.data),
};

/**
 * The link token is remembered on this device so a booth's station QR,
 * opened with the phone camera, knows who is scanning. Per-device only.
 */
const TOKEN_KEY = 'my-event:token';

export function rememberToken(token) {
  try { localStorage.setItem(TOKEN_KEY, token); } catch { /* private mode */ }
}

export function rememberedToken() {
  try { return localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
}

export function forgetToken() {
  try { localStorage.removeItem(TOKEN_KEY); } catch { /* private mode */ }
}

export function newScanId() {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  }
}

/** Station code from what a camera read: a full /station/<code> URL or the bare code. */
export function stationCodeFrom(text) {
  const m = /\/station\/([^/?#\s]+)/.exec(text || '');
  return m ? decodeURIComponent(m[1]) : (text || '').trim();
}

/** Mirrors MIN_PASSWORD_LENGTH in backend/src/me/me.util.ts. */
export const MIN_PASSWORD_LENGTH = 8;

/** What is wrong with a new password + its repeat, or null (also gates the submit button). */
export function passwordIssue(password, confirm) {
  if (password.length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters`;
  if (!password.trim()) return 'The password cannot be only spaces';
  if (password !== confirm) return 'The two passwords do not match';
  return null;
}

export const apiMessage = (err, fallback = 'Something went wrong. Please try again.') => {
  if (err.response?.status === 429) return 'Too many attempts. Try again in a minute.';
  const m = err.response?.data?.message;
  return (Array.isArray(m) ? m.join(', ') : m) || fallback;
};

export const scanMessage = (res) => {
  if (res.result === 'accepted') return `${res.activity.name}: recorded`;
  if (res.result === 'duplicate') return `${res.activity.name}: you already have this one`;
  return res.reason || 'Not recorded';
};
