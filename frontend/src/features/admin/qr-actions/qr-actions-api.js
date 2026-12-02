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
  station: (id) => api.get(`/admin/qr-actions/${id}/station`).then((res) => res.data),
  voidScan: (entryId, reason) =>
    api.post(`/admin/qr-actions/scans/${entryId}/void`, { reason }).then((res) => res.data),
};
