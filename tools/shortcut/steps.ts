import type { Value } from './plist.ts';
import {
  asText, CONTAINS, contains, detail, each, field, IS, is, isAfter, isBefore, isEmpty, isNot, itself, lacks, now, type Step, Steps, table,
  type Thing, variable,
} from './words.ts';

const LIST = 'rings.json';
const RECEIPT = 'rings-set.json';
/** How a whole list ends. One that is not there, or was cut off, does not. */
export const END = String.raw`\]\s*\}\s*$`;
const REMINDERS_LIST = 'Focus';
const LINK_BEGINS = 'obsidian://focus?ring=';

/** Focus's reminders are known by their link, so nobody else's are touched. Looking into a list that is not there would end the shortcut. */
const openAndFromFocus: Value = table('all', [
  { Property: 'URL', Operator: CONTAINS, Removable: true, Values: { String: LINK_BEGINS, Unit: 4 } },
  { Property: 'Is Completed', Operator: IS, Removable: true, Values: { Bool: false } },
]);

/**
 * One ring more on the very first run, taken away again at its end. So the phone asks for all that the shortcut
 * will ever need while somebody is there to answer, and makes the list before the first real ring needs it.
 */
const firstRing = { when: '2099-12-31 09:00', title: 'Focus rings is ready', link: `${LINK_BEGINS}ready` };

/** The steps of “Focus rings”, in the order in which the phone takes them. */
export function ringsSteps(): Step[] {
  const steps = new Steps();

  // The phone asks for Focus's folder when somebody adds the shortcut, so it is missing here. “/” is that folder itself.
  const folder = steps.add('documentpicker.open', { WFGetFilePath: '/' }, 'File');
  // On a Mac it starts as the list changes. By then the iPhone's reminders are not there yet, and each would come twice.
  const model = steps.add('getdevicedetails', { WFDeviceDetail: 'Device Model' }, 'Device Model');
  steps.when(is(model, 'Mac'), () => steps.add('delay', { WFDelayTime: 60 }));

  const file = steps.add('documentpicker.open', { WFFile: itself(folder), WFGetFilePath: LIST, WFFileErrorIfNotFound: false }, 'File');
  // A JSON file would be written anew on being read, with two signs for every slash of a link.
  const plain = steps.add('setitemname', { WFInput: itself(file), WFName: 'rings.txt' }, 'Renamed Item');
  const text = steps.add('detect.text', { WFInput: itself(plain) }, 'Text');
  const end = steps.add('text.match', { WFMatchTextPattern: END, text: asText(text) }, 'Matches');
  steps.when(isEmpty(end), () => steps.add('exit', {}));

  const receipt = steps.add('documentpicker.open', { WFFile: itself(folder), WFGetFilePath: RECEIPT, WFFileErrorIfNotFound: false }, 'File');
  steps.when(isEmpty(receipt), () => {
    const words = steps.add('gettext', { WFTextActionText: JSON.stringify(firstRing) }, 'Text');
    const ring = steps.add('detect.dictionary', { WFInput: itself(words) }, 'Dictionary');
    steps.add('appendvariable', { WFVariableName: 'To set', WFInput: itself(ring) });
  });
  const list = steps.add('detect.dictionary', { WFInput: itself(text) }, 'Dictionary');
  steps.add('appendvariable', { WFVariableName: 'To set', WFInput: itself(field(list, 'rings')) });

  const listName = steps.add('gettext', { WFTextActionText: REMINDERS_LIST }, 'Text');
  const before = steps.add('filter.reminders', { WFContentItemFilter: openAndFromFocus }, 'Reminders');
  const links = steps.add('gettext', { WFTextActionText: asText(detail(before, 'URL')) }, 'Text');
  steps.forEach(variable('To set'), () => {
    steps.when(lacks(links, field(each, 'link')), () => {
      const time = steps.add('detect.date', { WFInput: itself(field(each, 'when')) }, 'Dates');
      steps.when(isAfter(time, now), () => addReminder(steps, time, listName));
    });
  });

  const anHourAgo = steps.add('adjustdate', {
    WFDate: asText(now), WFAdjustOperation: 'Subtract',
    WFDuration: { Value: { Magnitude: '1', Unit: 'hr' }, WFSerializationType: 'WFQuantityFieldValue' },
  }, 'Adjusted Date');
  // Leaving Obsidian by the key that starts this makes two runs at once, and each adds what is missing. Of two alike
  // the older one stays, so that both runs take away the same.
  const after = steps.add('filter.reminders', {
    WFContentItemFilter: openAndFromFocus, WFContentItemSortProperty: 'Creation Date', WFContentItemSortOrder: 'Oldest First',
  }, 'Reminders');
  steps.forEach(after, () => {
    const link = detail(each, 'URL');
    const seen = steps.add('gettext', { WFTextActionText: asText(variable('Seen')) }, 'Text');
    steps.whenAny([lacks(text, link), contains(seen, link), isBefore(detail(each, 'Due Date'), anHourAgo)], () => complete(steps, each));
    steps.add('appendvariable', { WFVariableName: 'Seen', WFInput: itself(link) });
  });

  const copy = steps.add('setitemname', { WFInput: itself(text), WFName: RECEIPT }, 'Renamed Item');
  steps.add('documentpicker.save', { WFInput: itself(copy), WFFolder: itself(folder), WFAskWhereToSave: false, WFSaveFileOverwrite: true });
  // Without this the phone asks, when started by a link, whether it may hand out the file.
  steps.add('nothing', {});
  return steps.all;
}

function addReminder(steps: Steps, time: Thing, listName: Thing): void {
  const added = steps.add('addnewreminder', {
    WFCalendarItemTitle: asText(field(each, 'title')), WFCalendarDescriptor: itself(listName),
    WFAlertEnabled: 'Alert', WFAlertCondition: 'At Time', WFAlertCustomTime: asText(time),
    WFUrgent: itself(field(each, 'alarm')), WFURL: asText(field(each, 'link')),
  }, 'New Reminder');
  // Only a list in iCloud keeps links and rings as an alarm. In any other the next run would not know its own reminders.
  steps.when(isEmpty(detail(added, 'URL')), () => {
    complete(steps, added);
    steps.add('notification', {
      WFNotificationActionTitle: 'Focus needs Reminders in iCloud',
      WFNotificationActionBody: 'Turn it on in Settings, under your name, then run this again.',
    });
    steps.add('exit', {});
  });
  // Without a list of that name the phone puts the reminder into another one, and says nothing.
  const landedIn = steps.add('gettext', { WFTextActionText: asText(detail(added, 'List')) }, 'Text');
  steps.whenAll([isNot(landedIn, listName), isEmpty(variable('New list'))], () => {
    const made = steps.add('com.apple.reminders.TTRCreateListAppIntent', {
      AppIntentDescriptor: {
        AppIntentIdentifier: 'TTRCreateListAppIntent', BundleIdentifier: 'com.apple.reminders', Name: 'Reminders', TeamIdentifier: '0000000000',
      },
      name: asText(listName),
    }, 'List');
    steps.add('setvariable', { WFVariableName: 'New list', WFInput: itself(made) });
  });
}

function complete(steps: Steps, reminder: Thing): void {
  steps.add('setters.reminders', {
    Mode: 'Set', WFInput: itself(reminder), WFContentItemPropertyName: 'Is Completed', WFReminderContentItemIsCompleted: 1,
  });
}
