import { stringify } from 'yaml';

/** The file the table is kept in, in the Focus folder. */
export const TASK_TABLE = 'Tasks.base';

/** The version of Obsidian from which its Bases can group a table. */
export const TABLES_SINCE = '1.10.0';

/** Otherwise a long path is broken over two lines, and `withFolder` would not find it. */
const UNBROKEN = { lineWidth: 0 };

/** A table of the open tasks for Obsidian's own Bases, the most urgent first. `folder` is the vault path of their notes. */
export function taskTable(folder: string): string {
  const table = {
    filters: { and: [inFolder(folder), 'note.done.isEmpty()'] },
    properties: {
      'note.urgency': { displayName: 'Urgency' },
      'note.due': { displayName: 'Due' },
      'note.minutes': { displayName: 'Minutes' },
      'note.review-on': { displayName: 'Back on' },
    },
    views: [
      {
        type: 'table',
        name: 'Open tasks',
        groupBy: { property: 'note.urgency', direction: 'DESC' },
        order: ['file.name', 'note.due', 'note.minutes', 'note.review-on'],
        sort: [{ property: 'note.due', direction: 'ASC' }],
      },
    ],
  };
  return stringify(table, UNBROKEN);
}

/** The table once the notes are in another folder. Only the line about the folder changes, and only while it is as Focus wrote it. */
export function withFolder(table: string, was: string, is: string): string {
  const line = (folder: string) => `- ${stringify(inFolder(folder), UNBROKEN)}`;
  return table.replace(line(was), () => line(is));
}

function inFolder(folder: string): string {
  return `file.inFolder(${JSON.stringify(folder)})`;
}
