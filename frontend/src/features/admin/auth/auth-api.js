import api from '../../../axios-instance';

export const authApi = {
  me: () => api.get('/auth/me').then(res => res.data),
  login: (email, password) => api.post('/auth/login', { email, password }).then(res => res.data),
};
