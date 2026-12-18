/* Where the dataset comes from: the API first, then the demo copy that ships with the site. */
import { S, setDataset, update } from './store.ts';

const API = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
const TIMEOUT_MS = 10_000;

async function getJson(url: string): Promise<unknown> {
  const r = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!r.ok) throw new Error(`${url} answered ${r.status}`);
  return r.json();
}
function accept(raw: unknown) {
  const r = setDataset(raw);
  if (r.errors.length) throw new Error('Dataset rejected: ' + r.errors.slice(0, 3).join('; '));
}
const loadBackup = async () => accept(await getJson(`${import.meta.env.BASE_URL}demo-dataset.json`));

/** Resolves once a dataset is ready. Rejects only if the API and the bundled copy both fail. */
export async function loadDataset() {
  try {
    accept(await getJson(`${API}/api/dataset`));
    update(() => { S.origin = 'api'; });
  } catch (e) {
    console.warn('API unavailable, using the bundled demo data.', e);
    await loadBackup();
    update(() => { S.origin = 'backup'; });
  }
}
