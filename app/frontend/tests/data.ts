import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Dataset } from '../src/engine/index.ts';

export const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export const demoText = readFileSync(path('../public/demo-dataset.json'), 'utf8');
/** A fresh copy each time, so a test can damage it freely. */
export const demo = (): Dataset => JSON.parse(demoText);
