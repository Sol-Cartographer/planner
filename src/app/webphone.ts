/** The phone itself. Its shell answers every call through the handler it puts into the page, and speaks up through `focusFromPhone`. */

import type { Phone, PhoneCall, PhoneCalls, PhoneNews } from './phone.ts';

declare global {
  interface Window {
    webkit: { messageHandlers: { focus: { postMessage(call: { name: PhoneCall; input: unknown }): Promise<unknown> } } };
    focusFromPhone: (news: PhoneNews) => void;
  }
}

export class WebPhone implements Phone {
  ask<Name extends PhoneCall>(name: Name, ...input: Parameters<PhoneCalls[Name]>): Promise<ReturnType<PhoneCalls[Name]>> {
    const answer = window.webkit.messageHandlers.focus.postMessage({ name, input: input[0] ?? null });
    return answer as Promise<ReturnType<PhoneCalls[Name]>>;
  }

  listen(hear: (news: PhoneNews) => void): void {
    window.focusFromPhone = hear;
  }
}
