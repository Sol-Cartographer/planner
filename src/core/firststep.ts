/**
 * A first step for a task that was typed without one.
 *
 * With no assistant, every new task used to get the same line, which reads as
 * boilerplate by the second card. These rules look at the title's opening verb
 * and offer a small, private, reversible action that fits it. The person's own
 * first step, when they give one, always wins; this is only the fallback.
 */

/** Used when the title gives nothing to go on. */
export const DEFAULT_STEP = 'Open it and look for two minutes.';

interface StepRule {
  /** Matches the verb the title opens with. */
  opensWith: RegExp;
  /** Builds the step from the rest of the title, the thing the verb acts on. */
  step: (thing: string) => string;
}

/** Checked in order; the first match wins. Longer phrases come before the verbs they start with. */
const RULES: readonly StepRule[] = [
  { opensWith: /^(call|phone|ring)\b/i, step: (thing) => `Find the number for ${thing}. You can stop there.` },
  {
    opensWith: /^(reply to|write to|email|message|text|reply|ask)\b/i,
    step: (thing) => `Open a draft to ${thing}. Write one ugly sentence.`,
  },
  {
    opensWith: /^(pay|book|schedule|cancel|renew|file|submit|register|apply for)\b/i,
    step: (thing) => `Find the page or form for ${thing} and leave it open.`,
  },
  {
    opensWith: /^(write|draft|outline|plan|prepare|prep)\b/i,
    step: (thing) => `Open a blank note and write one rough line for ${thing}.`,
  },
  { opensWith: /^(read|review|check|study|watch)\b/i, step: (thing) => `Open ${thing} and look at only the first part.` },
  { opensWith: /^(clean|tidy|pack|fix|sort|wash)\b/i, step: (thing) => `Touch one piece of ${thing} for two minutes.` },
  { opensWith: /^(buy|order)\b/i, step: (thing) => `Open the shop page and find ${thing}.` },
];

const LEADING_PUNCTUATION = /^[\s:,;–—-]+/;
const TRAILING_PUNCTUATION = /[.!?,;:]+$/;

/** A first step suited to the title, or `DEFAULT_STEP` when no rule fits. */
export function suggestStep(title: string): string {
  const text = title.trim();
  for (const rule of RULES) {
    const verb = rule.opensWith.exec(text);
    if (!verb) continue;
    const thing = text.slice(verb[0].length).replace(LEADING_PUNCTUATION, '').replace(TRAILING_PUNCTUATION, '').trim();
    return rule.step(thing === '' ? 'it' : thing);
  }
  return DEFAULT_STEP;
}
