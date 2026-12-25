import { start } from './start.tsx';
import { WebPhone } from './webphone.ts';

void start(new WebPhone(), document.getElementById('app') as HTMLElement);
