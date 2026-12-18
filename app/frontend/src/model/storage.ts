export const Store = {
  get<T>(k: string, d: T): T { try { return JSON.parse(localStorage.getItem('tacticly.' + k) ?? 'null') ?? d; } catch { return d; } },
  set(k: string, v: unknown): boolean { try { localStorage.setItem('tacticly.' + k, JSON.stringify(v)); return true; } catch { return false; } }
};
