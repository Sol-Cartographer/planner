import { createHash } from 'node:crypto';

import type { Value } from './plist.ts';

/** Something an earlier step has made, or that the phone knows: it can be put into a later step. */
export type Thing = { [key: string]: Value };

type Fields = { [key: string]: Value };

/** One step as Apple writes it down. */
export interface Step extends Fields {
  WFWorkflowActionIdentifier: string;
  WFWorkflowActionParameters: Fields;
}

/** The same name gives the same number every time, so that a new file differs from the last one only where a step does. */
export function numberFor(name: string): string {
  const hex = createHash('sha256').update(name).digest('hex').toUpperCase();
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20, 32)].join('-');
}

export const now: Thing = { Type: 'CurrentDate' };
export const variable = (name: string): Thing => ({ Type: 'Variable', VariableName: name });
/** What a “Repeat with Each” is at. */
export const each = variable('Repeat Item');

/** One field of a dictionary. */
export const field = (thing: Thing, key: string): Thing =>
  ({ ...thing, Aggrandizements: [{ Type: 'WFDictionaryValueVariableAggrandizement', DictionaryKey: key }] });

/** One detail of a reminder, by Apple's name for it. */
export const detail = (thing: Thing, name: string): Thing =>
  ({ ...thing, Aggrandizements: [{ Type: 'WFPropertyVariableAggrandizement', PropertyName: name }] });

/** For a step that takes the thing as it is. */
export const itself = (thing: Thing): Value => ({ Value: thing, WFSerializationType: 'WFTextTokenAttachment' });

/** For a step that takes words, maybe with some before the thing. Apple marks the place of a thing among them with a sign of its own. */
export const asText = (thing: Thing, before = ''): Value => ({
  Value: { string: `${before}\uFFFC`, attachmentsByRange: { [`{${before.length}, 1}`]: thing } },
  WFSerializationType: 'WFTextTokenString',
});

/** Apple's numbers for what an “If” or a filter compares. */
export const IS = 4;
export const CONTAINS = 99;

/** Something that an “If” can ask. */
export type Question = Fields;

const ask = (thing: Thing, condition: number, about: Fields): Question =>
  ({ WFInput: { Type: 'Variable', Variable: itself(thing) }, WFCondition: condition, ...about });

export const isBefore = (thing: Thing, date: Thing): Question => ask(thing, 0, { WFDate: asText(date) });
export const isAfter = (thing: Thing, date: Thing): Question => ask(thing, 2, { WFDate: asText(date) });
export const is = (thing: Thing, words: string): Question => ask(thing, IS, { WFConditionalActionString: words });
export const isNot = (thing: Thing, text: Thing): Question => ask(thing, 5, { WFConditionalActionString: asText(text) });
export const isEmpty = (thing: Thing): Question => ask(thing, 101, {});
export const contains = (thing: Thing, text: Thing): Question => ask(thing, CONTAINS, { WFConditionalActionString: asText(text) });
export const lacks = (thing: Thing, text: Thing): Question => ask(thing, 999, { WFConditionalActionString: asText(text) });

/** Apple's form for several questions or filters at once. */
export const table = (joined: 'any' | 'all', rows: Fields[]): Value => ({
  Value: { WFActionParameterFilterPrefix: joined === 'any' ? 0 : 1, WFContentPredicateBoundedDate: false, WFActionParameterFilterTemplates: rows },
  WFSerializationType: 'WFContentPredicateTableTemplate',
});

/** A shortcut while it is being written down, one step after the other. */
export class Steps {
  readonly all: Step[] = [];

  /** Adds a step and gives back what it makes, by the name that the phone shows for it. */
  add(action: string, parameters: Fields, makes = ''): Thing {
    const uuid = numberFor(`step ${this.all.length}`);
    const identifier = action.startsWith('com.apple.') ? action : `is.workflow.actions.${action}`;
    this.all.push({ WFWorkflowActionIdentifier: identifier, WFWorkflowActionParameters: { UUID: uuid, ...parameters } });
    return { Type: 'ActionOutput', OutputName: makes, OutputUUID: uuid };
  }

  when(question: Question, inside: () => void): void {
    this.#block('conditional', question, inside);
  }

  whenAny(questions: Question[], inside: () => void): void {
    this.#block('conditional', { WFConditions: table('any', questions) }, inside);
  }

  whenAll(questions: Question[], inside: () => void): void {
    this.#block('conditional', { WFConditions: table('all', questions) }, inside);
  }

  forEach(things: Thing, inside: () => void): void {
    this.#block('repeat.each', { WFInput: itself(things) }, inside);
  }

  /** Shows the words with a key for each choice, and takes the steps of the one that is tapped. */
  choose(words: Value, choices: Record<string, () => void>): void {
    const action = 'choosefrommenu';
    const keys = Object.keys(choices);
    this.#block(action, { WFMenuPrompt: words, WFMenuItems: keys }, (GroupingIdentifier) => {
      for (const [key, inside] of Object.entries(choices)) {
        this.add(action, { GroupingIdentifier, WFControlFlowMode: 1, WFMenuItemTitle: key });
        inside();
      }
    });
  }

  /** The beginning and the end of a block are steps of their own, held together by a number. */
  #block(action: string, parameters: Fields, inside: (group: string) => void): void {
    const GroupingIdentifier = numberFor(`block ${this.all.length}`);
    this.add(action, { GroupingIdentifier, WFControlFlowMode: 0, ...parameters });
    inside(GroupingIdentifier);
    this.add(action, { GroupingIdentifier, WFControlFlowMode: 2 });
  }
}
