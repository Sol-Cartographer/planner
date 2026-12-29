import { itself, type Steps, type Thing } from './words.ts';

/** Focus's folder, and the first step of every shortcut: the phone asks which one it is when somebody adds the shortcut. */
export function focusFolder(steps: Steps): Thing {
  // “/” is the chosen folder itself.
  return steps.add('documentpicker.open', { WFGetFilePath: '/' }, 'File');
}

/** What stands in a file of that folder, or nothing when there is none. */
export function textOf(steps: Steps, folder: Thing, name: string): Thing {
  const file = steps.add('documentpicker.open', { WFFile: itself(folder), WFGetFilePath: name, WFFileErrorIfNotFound: false }, 'File');
  // A JSON file would be written anew on being read, with two signs for every slash of a link.
  const plain = steps.add('setitemname', { WFInput: itself(file), WFName: name.replace(/\.\w+$/, '.txt') }, 'Renamed Item');
  return steps.add('detect.text', { WFInput: itself(plain) }, 'Text');
}

/** Writes a file of that folder, over the one that is there. */
export function writeText(steps: Steps, folder: Thing, name: string, text: Thing): void {
  const file = steps.add('setitemname', { WFInput: itself(text), WFName: name }, 'Renamed Item');
  steps.add('documentpicker.save', { WFInput: itself(file), WFFolder: itself(folder), WFAskWhereToSave: false, WFSaveFileOverwrite: true });
}
