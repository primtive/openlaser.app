import { api, type Machine, type User } from './api';

class Account {
  user = $state.raw<User | null>(null);
  machine = $state.raw<Machine>({ state: 'unknown' });
  revision = $state('');

  connect() {
    const source = new EventSource('/api/events');
    source.addEventListener('state', ({ data }) => {
      const snapshot = JSON.parse(data) as {
        machine: Machine;
        jobs_revision: number | null;
        history_revision?: number;
      };
      this.machine = snapshot.machine;
      this.revision = `${snapshot.jobs_revision}:${snapshot.history_revision ?? 0}`;
    });
    source.onerror = () => {
      this.machine = { state: 'unknown', detail: 'Соединение с сайтом прервано' };
    };
    return () => source.close();
  }

  async login(email: string) {
    this.user = await api<User>('/auth/login', 'POST', { email });
  }

  async logout() {
    await api('/auth/logout', 'POST');
    this.user = null;
    this.machine = { state: 'unknown' };
  }
}

export const account = new Account();
