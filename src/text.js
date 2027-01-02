// Only for Node. The build takes the words out of the dictionary of each language and leaves this file out.
import { readFileSync } from 'node:fs';

const dict = JSON.parse(readFileSync(new URL('../locales/en/messages.json', import.meta.url), 'utf8'));
export const t = (key, vars = {}) => key.split('.').reduce((o, k) => o[k], dict).replace(/\{(\w+)\}/g, (_, k) => vars[k]);
