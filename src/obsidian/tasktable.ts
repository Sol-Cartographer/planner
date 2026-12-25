import { stringify } from 'yaml';

/** The file the table is kept in, in the Focus folder. */
export const TASK_TABLE = 'Tasks.base';

/** The version of Obsidian from which its Bases can group a table. */
export const TABLES_SINCE = '1.10.0';

/** A table of the open tasks for Obsidian's own Bases, the most urgent first. `folder` is the vault path of their notes. */
export function taskTable(folder: string): string {
  return stringify({
    filters: { and: [`file.inFolder(${JSON.stringify(folder)})`, 'note.done.isEmpty()'] },
    properties: {
      'note.urgency': { displayName: 'Urgency' },
      'note.due': { displayName: 'Due' },
      'note.minutes': { displayName: 'Minutes' },
    },
    views: [
      {
        type: 'table',
        name: 'Open tasks',
        groupBy: { property: 'note.urgency', direction: 'DESC' },
        order: ['file.name', 'note.due', 'note.minutes'],
        sort: [{ property: 'note.due', direction: 'ASC' }],
      },
    ],
  });
}
