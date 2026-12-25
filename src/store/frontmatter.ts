import { isMap, parseDocument, stringify } from 'yaml';
import type { Document, Pair, ParsedNode } from 'yaml';

/**
 * The properties at the top of a note, read and changed as text. A change rewrites the value it is
 * about and nothing else, because the rest of the block is the person's, down to its spacing.
 */

export type Fields = Record<string, unknown>;

/** The byte order mark some programs start a file with, and then the block between its two fences, found as Obsidian finds it. */
const HEAD = /^(\uFEFF?)(?:(---\r?\n)((?:[^\n]*\n)*?)(---[ \t]*(?:\r?\n|$)))?/;

/** A name at the very start of a line, its colon, and the lines after it that can belong to it: blank, further in, of a list, or a comment. */
const PROPERTY = /^("[^"\n]+"[ \t]*|'[^'\n]+'[ \t]*|[^\s"'#:-][^:\n]*):[^\n]*\n(?:(?=[\s\]}#]|-\s)[^\n]*\n)*/gm;

/** The blank lines and comments after the last words of a property. */
const AFTER_WORDS = /(?:\n[ \t\r]*(?:#[^\n]*)?)+$/;

/** A value on one line, however long, and nothing at all for an empty one, as Obsidian writes it. */
const STYLE = { lineWidth: 0, nullStr: '', blockQuote: false, doubleQuotedAsJSON: true } as const;

interface Property {
  key: string;
  value: unknown;
  /** Where in the block the value stands: from right behind the colon to its last character. */
  from: number;
  to: number;
  /** Comments typed in front of the value. They are not the value, so they stay when it is replaced. */
  comments: string;
}

export function lineBreakOf(text: string): string {
  return /\r?\n/.exec(text)?.[0] ?? '\n';
}

function partsOf(text: string) {
  const [head = '', mark = '', opening = '', block = '', closing = ''] = HEAD.exec(text) ?? [];
  return { mark, opening, block, closing, body: text.slice(head.length) };
}

function propertyIn(block: string, document: Document, { key, value, srcToken }: Pair<ParsedNode, ParsedNode | null>): Property {
  const inFront = srcToken?.sep ?? [];
  const header = srcToken?.value?.type === 'block-scalar' ? srcToken.value.props : [];
  const from = (inFront.find(({ type }) => type === 'map-value-ind')?.offset ?? key.range[1]) + 1;
  const to = Math.max(from, block.slice(0, value?.range[1] ?? 0).trimEnd().length);
  const comments = [...inFront, ...header].flatMap((token) => (token.type === 'comment' && token.offset < to ? ` ${token.source}` : []));
  return { key: String(key.toJS(document)), value: value?.toJS(document) ?? null, from, to, comments: comments.join('') };
}

/** The properties of a block, or null when it does not parse as a list of properties. */
function parsed(block: string): Property[] | null {
  const document = parseDocument(block, { keepSourceTokens: true, uniqueKeys: false });
  const { contents, errors } = document;
  if (errors.length > 0 || (contents !== null && !isMap(contents))) return null;
  try {
    return (contents?.items ?? []).map((pair) => propertyIn(block, document, pair));
  } catch {
    // To YAML `*soon*` is an alias of something named "soon*", and there is no such thing.
    return null;
  }
}

/** A property that does not parse even by itself, such as `title: Call: mum`: its value is the words as typed. */
function asTyped(lines: string, name: string): Property {
  const from = name.length + 1;
  const to = lines.replace(AFTER_WORDS, '').trimEnd().length;
  return { key: name.trim().replace(/^(["'])(.*)\1$/, '$2'), value: lines.slice(from, to).trim(), from, to, comments: '' };
}

/** The properties of a block that does not parse, each read by itself, so that one slip never costs the others. */
function oneByOne(block: string): Property[] {
  return [...block.matchAll(PROPERTY)].map(({ 0: lines, 1: name = '', index }) => {
    const property = parsed(lines)?.[0] ?? asTyped(lines, name);
    return { ...property, from: property.from + index, to: property.to + index };
  });
}

function propertiesIn(block: string): Property[] {
  return parsed(block) ?? oneByOne(block);
}

/** Of a name that is there twice the last counts, as it does for most readers of YAML. */
function fieldsIn(block: string): Fields {
  return Object.fromEntries(propertiesIn(block).map(({ key, value }) => [key, value]));
}

function valueText(value: unknown): string {
  return stringify({ key: value }, STYLE).slice('key:'.length, -1);
}

function withChanges(block: string, changes: Fields, lineBreak: string): string {
  const own = new Map(propertiesIn(block).map((property) => [property.key, property]));
  // New ones stand as far in as those that are there.
  const indentation = /^ *(?=[^\s#])/m.exec(block)?.[0] ?? '';
  const changed: Property[] = [];
  let added = '';
  for (const [key, value] of Object.entries(changes)) {
    const property = own.get(key);
    if (property === undefined) added += `${indentation}${key}:${valueText(value)}${lineBreak}`;
    else if (property.value !== value) changed.push({ ...property, value });
  }

  // From the last to the first, so that the places of the others still hold.
  changed.sort((a, b) => b.from - a.from);
  let text = block;
  for (const { from, to, value, comments } of changed) text = text.slice(0, from) + valueText(value) + comments + text.slice(to);
  return text + added;
}

/** Whether a changed block says what was asked for and otherwise the same as before. */
function isSound(before: string, after: string, changes: Fields): boolean {
  if (parsed(before) !== null && parsed(after) === null) return false;
  return JSON.stringify(fieldsIn(after)) === JSON.stringify({ ...fieldsIn(before), ...changes });
}

export function readNote(text: string): { fields: Fields; body: string } {
  const { block, body } = partsOf(text);
  return { fields: fieldsIn(block), body };
}

/**
 * The note with these properties changed. Those it does not have yet go at the end of the block, and
 * a note without a block gets one. Throws when the block is written in a way that cannot be changed
 * one value at a time, such as `{ title: Call mum }`.
 */
export function withFields(text: string, changes: Fields): string {
  const { mark, opening, block, closing, body } = partsOf(text);
  const lineBreak = lineBreakOf(block || text);
  const fence = `---${lineBreak}`;
  const changed = withChanges(block, changes, lineBreak);
  if (!isSound(block, changed, changes)) throw new Error('The properties of this note are written in a way Focus cannot change safely.');
  return mark + (opening || fence) + changed + (closing || fence) + body;
}

/** The note with other text under its properties. */
export function withBody(text: string, body: string): string {
  return text.slice(0, text.length - partsOf(text).body.length) + body;
}
