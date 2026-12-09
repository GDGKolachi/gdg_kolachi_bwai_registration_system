import api from '../../../axios-instance';

export const attendeesApi = {
  directory: (params) => api.get('/admin/attendees', { params }).then((res) => res.data),
  profile: (id) => api.get(`/admin/attendees/${id}`).then((res) => res.data),
  myEventLink: (id) => api.get(`/admin/attendees/${id}/my-event-link`).then((res) => res.data),
  sendMyEventLink: (id) => api.post(`/admin/attendees/${id}/my-event-link/send`).then((res) => res.data),
  views: (id) => api.get(`/admin/attendees/${id}/views`).then((res) => res.data),
  addNote: (id, data) => api.post(`/admin/attendees/${id}/notes`, data).then((res) => res.data),
  pools: (includeArchived = false) =>
    api.get('/admin/talent-pools', { params: { include_archived: includeArchived } }).then((res) => res.data),
  createPool: (data) => api.post('/admin/talent-pools', data).then((res) => res.data),
  updatePool: (id, data) => api.patch(`/admin/talent-pools/${id}`, data).then((res) => res.data),
  poolMembers: (id) => api.get(`/admin/talent-pools/${id}/members`).then((res) => res.data),
  setMembership: (poolId, attendeeId, data) =>
    api.post(`/admin/talent-pools/${poolId}/members/${attendeeId}`, data).then((res) => res.data),
};
