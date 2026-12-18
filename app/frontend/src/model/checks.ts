/* The optional event-level modules, shown only when the dataset carries the events they need. */
import { DATA, FEATURES, view } from './store.ts';

export const MODULES = {
  shotMap: { n: 'Shot map', need: 'shots with x and y coordinates', has: () => DATA.meta.capabilities?.shotLocations !== false && view().shots.length > 0 },
  heatmap: { n: 'Touch heatmap', need: 'touches with x and y coordinates', has: () => false },
  passNetwork: { n: 'Passing network', need: 'passes with passer and receiver', has: () => false }
};
export type ModuleId = keyof typeof MODULES;
export const moduleOn = (k: ModuleId) => FEATURES[k] === 'auto' && MODULES[k].has();

