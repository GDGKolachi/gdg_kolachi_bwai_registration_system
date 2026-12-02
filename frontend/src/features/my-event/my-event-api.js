import api from '../../axios-instance';

/**
 * Attendee-facing My Event endpoints. Authorised by the signed token in the
 * personal link; nothing here needs a login.
 */
export const myEventApi = {
  get: (token) => api.get(`/public/me/${encodeURIComponent(token)}`).then((res) => res.data),
  requestLink: (email) => api.post('/public/me/request-link', { email }).then((res) => res.data),
  station: (code) => api.get(`/public/stations/${encodeURIComponent(code)}`).then((res) => res.data),
  scanStation: (token, code, clientScanId) =>
    api
      .post(`/public/me/${encodeURIComponent(token)}/stations/${encodeURIComponent(code)}/scan`, {
        client_scan_id: clientScanId,
      })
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

export const scanMessage = (res) => {
  if (res.result === 'accepted') return `${res.activity.name}: recorded`;
  if (res.result === 'duplicate') return `${res.activity.name}: you already have this one`;
  return res.reason || 'Not recorded';
};
