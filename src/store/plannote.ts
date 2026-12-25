/** The plan: time set aside for tasks, one line a block, with whatever else the person writes there. */

import { ASSUMED_APPOINTMENT_MINUTES } from '../core/dayplan.ts';
import type { Block, Day } from '../core/types.ts';
import { CLOCK, between, clockText, readTimedLine, withLinesAtEnd } from './vaultnotes.ts';

/** A link to a note, with or without other words shown for it. The look-ahead lets a note's own name end in a bracket. */
const LINK = /\[\[(.+?)(?:\|.*?)?\]\](?!\])/;

/** The name of the note a plan line is about: the one it links to, in whatever folder, or else its words as they are. */
function noteName(words: string): string {
  const target = LINK.exec(words)?.[1] ?? words;
  return target.slice(target.lastIndexOf('/') + 1).trim().replace(/\.md$/, '');
}

/**
 * Blocks are bullets written `- 2026-12-24 14:00-14:45 [[Tax upload]]`. A line somebody wrote
 * without an end is still a plan, so it is taken to last as long as an appointment without one.
 */
function readBlock(line: string): Block | null {
  const timed = readTimedLine(line);
  if (timed === null) return null;
  const taskId = noteName(timed.words);
  return taskId === '' ? null : { day: timed.day, time: timed.time, minutes: timed.minutes ?? ASSUMED_APPOINTMENT_MINUTES, taskId };
}

/** The blocks on these days, both included, in the order they are written. */
export function parseBlocks(text: string, from: Day, to: Day): Block[] {
  return between(text.split('\n').flatMap((line) => readBlock(line) ?? []), from, to);
}

/**
 * One block as a line of the plan note, in the shape `parseBlocks` reads. The task is a link, which
 * the log avoids on purpose and the plan wants: Obsidian then follows the note when the person
 * renames it, and the plan is one tap from the task.
 */
export function blockLine(block: Block): string {
  return `- ${block.day} ${clockText(block)} [[${block.taskId}]]`;
}

/** A piece of the plan note that stays whole: a block with whatever is written under it, further in, or any other line by itself. */
interface PlanPiece {
  /** Null for the person's own text. */
  block: Block | null;
  text: string;
}

/** How far in a text starts; -1 for a blank line, which is under nothing. */
function indentation(text: string): number {
  return text.search(/\S/);
}

function planPieces(text: string): PlanPiece[] {
  const pieces: PlanPiece[] = [];
  for (const line of text.split('\n')) {
    const block = readBlock(line);
    const above = pieces.at(-1);
    const isUnderBlock = above !== undefined && above.block !== null && block === null && indentation(line) > indentation(above.text);
    if (isUnderBlock) above.text += `\n${line}`;
    else pieces.push({ block, text: line });
  }
  return pieces;
}

/** Whether a piece is a block and nothing else. Words beside its link, shown for it or written under it are the person's. */
function isOnlyABlock({ text }: PlanPiece): boolean {
  const words = readTimedLine(text)?.words ?? '';
  const target = LINK.exec(words)?.[1];
  return target !== undefined && words === `[[${target}]]`;
}

/** What stays of a piece whose block is gone: nothing when it was only a block, and otherwise all of it but the time. */
function remains(piece: PlanPiece): string[] {
  return isOnlyABlock(piece) ? [] : [piece.text.replace(CLOCK, '')];
}

/** Takes the first piece whose block is the one meant out of the list. */
function take(pieces: PlanPiece[], isMeant: (block: Block) => boolean): string | undefined {
  const index = pieces.findIndex(({ block }) => block !== null && isMeant(block));
  return index === -1 ? undefined : pieces.splice(index, 1)[0]?.text;
}

/**
 * The text for each of these blocks. It takes what it can use out of the day's old pieces: the one
 * that says the block already, as it is written, or one of the same task with only its time
 * changed. The person may have added words to it, and Obsidian a folder to its link.
 */
function textsFor(blocks: readonly Block[], old: PlanPiece[]): string[] {
  const staying = blocks.map((block) => take(old, (was) => blockLine(was) === blockLine(block)));
  const moved = (block: Block) => take(old, (was) => was.taskId === block.taskId)?.replace(CLOCK, `${block.day} ${clockText(block)} `);
  return blocks.map((block, index) => staying[index] ?? moved(block) ?? blockLine(block));
}

/**
 * The plan note with these as all the blocks of the day, in order of time. They stand where the
 * day's old lines were, or at the end when it had none.
 *
 * Plans of days before `today` go at the same time: they are Focus's own bookkeeping, the log says
 * what happened, and a task that was avoided must not collect them as backlinks. Nothing the
 * person wrote ever goes, on a line of its own or added to a block.
 */
export function withDayBlocks(text: string, day: Day, today: Day, blocks: readonly Block[]): string {
  const isOfDay = ({ block }: PlanPiece) => block?.day === day;
  const isOldPlan = (piece: PlanPiece) => piece.block !== null && piece.block.day < today && isOnlyABlock(piece);
  const pieces = planPieces(text).filter((piece) => isOfDay(piece) || !isOldPlan(piece));

  const old = pieces.filter(isOfDay);
  const wanted = between(blocks, day, day).sort((a, b) => a.time.localeCompare(b.time));
  // What this uses it takes out of `old`, so what is left there afterwards is for blocks that are gone.
  const written = textsFor(wanted, old);
  const others = pieces.filter((piece) => !isOfDay(piece)).map((piece) => piece.text);

  const place = pieces.findIndex(isOfDay);
  if (place === -1) return withLinesAtEnd(others.join('\n'), written);
  return [...others.slice(0, place), ...written, ...old.flatMap(remains), ...others.slice(place)].join('\n');
}

/** `change` is handed the blocks the text has for the day, and gives back the ones it should have. */
export function withDayChanged(text: string, day: Day, today: Day, change: (blocks: Block[]) => readonly Block[]): string {
  return withDayBlocks(text, day, today, change(parseBlocks(text, day, day)));
}
