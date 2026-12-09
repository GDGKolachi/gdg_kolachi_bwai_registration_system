import api from '../../../axios-instance';

export const qrActionsApi = {
  listForEvent: (eventId) => api.get(`/admin/events/${eventId}/qr-actions`).then((res) => res.data),
  listActive: () => api.get('/admin/qr-actions/active').then((res) => res.data),
  get: (id) => api.get(`/admin/qr-actions/${id}`).then((res) => res.data),
  scans: (id) => api.get(`/admin/qr-actions/${id}/scans`).then((res) => res.data),
  create: (eventId, data) => api.post(`/admin/events/${eventId}/qr-actions`, data).then((res) => res.data),
  update: (id, data) => api.patch(`/admin/qr-actions/${id}`, data).then((res) => res.data),
  setState: (id, state) => api.post(`/admin/qr-actions/${id}/state`, { state }).then((res) => res.data),
  remove: (id) => api.delete(`/admin/qr-actions/${id}`).then((res) => res.data),
  scan: (id, qrData, clientScanId) =>
    api
      .post(`/admin/qr-actions/${id}/scan`, { qr_data: qrData, client_scan_id: clientScanId })
      .then((res) => res.data),
  lookup: (eventId, qrData) =>
    api.post(`/admin/events/${eventId}/scan-lookup`, { qr_data: qrData }).then((res) => res.data),
  /** Plain check-in, for events without a check-in action. */
  checkin: (registrationId) => api.patch(`/admin/qr-scan/${registrationId}/attend`).then((res) => res.data),
  /** Hackathon check-in: also assigns a team and queues the credits email. */
  hackathonCheckin: (registrationId) =>
    api.post(`/admin/hackathon-checkin/${registrationId}`, { source: 'qr' }).then((res) => res.data),
  station: (id) => api.get(`/admin/qr-actions/${id}/station`).then((res) => res.data),
  /** Form actions: every response, with who sent it. */
  responses: (id) => api.get(`/admin/qr-actions/${id}/responses`).then((res) => res.data),
  /** The event's forms with response counts. */
  eventForms: (eventId) => api.get(`/admin/events/${eventId}/forms`).then((res) => res.data),
  voidScan: (entryId, reason) =>
    api.post(`/admin/qr-actions/scans/${entryId}/void`, { reason }).then((res) => res.data),
};
