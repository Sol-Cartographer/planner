import { pauseSteps } from './pause.ts';
import type { Value } from './plist.ts';
import { ringsSteps } from './rings.ts';
import { numberFor, type Step } from './words.ts';

// When the phone runs them by itself. Somebody who adds a shortcut finds its automations switched off, and has to switch them on.
const whenToRing: Value[] = [
  {
    WFTriggerIdentifier: 'WFAppInFocusTrigger',
    WFTriggerUUID: numberFor('Obsidian is closed'),
    WFTriggerSerializedParameters: { WFAppState: 'closed', WFSelectedApps: { BundleIdentifier: 'md.obsidian', Name: 'Obsidian' } },
  },
  {
    WFTriggerIdentifier: 'WFTimeOfDayTrigger',
    WFTriggerUUID: numberFor('every morning'),
    WFTriggerMinimumClientVersion: '5114',
    WFTriggerSerializedParameters: { WFTimeComponents: { hour: 5, minute: 0 } },
  },
];

const anAppOpens = numberFor('an app is opened');
const whenToPause: Value[] = [
  { WFTriggerIdentifier: 'WFAppInFocusTrigger', WFTriggerUUID: anAppOpens, WFTriggerSerializedParameters: { WFAppState: 'opened' } },
];

/** What the phone asks when somebody adds a shortcut; the answer goes into the first step. The blue word is Apple's own folder, “Shortcuts”. */
const whichFolder: Value = {
  Category: 'Parameter', ActionIndex: 0, ParameterKey: 'WFFile', Text: 'Tap the blue word, and choose the folder where Focus keeps its notes.',
};

/** The phone takes one app here; more can be added in the shortcut itself. */
const whichApp: Value = {
  Category: 'Trigger', TriggerUUID: anAppOpens, ParameterKey: 'WFSelectedApps', Text: 'Choose the app that swallows you most. You can add more later.',
};

/** A ring with a dot in it, in orange, as Focus has it. */
const icon: Value = { WFWorkflowIconGlyphNumber: 59849, WFWorkflowIconStartColor: 0xfd6631ff };

const shortcut = (steps: Step[], automations: Value[], questions: Value[]) => ({
  WFWorkflowActions: steps,
  WFWorkflowTriggers: automations,
  WFWorkflowImportQuestions: questions,
  WFWorkflowIcon: icon,
  WFWorkflowClientVersion: '5206.0.6',
  WFWorkflowMinimumClientVersion: 900,
  WFWorkflowMinimumClientVersionString: '900',
  WFWorkflowTypes: [],
  WFQuickActionSurfaces: [],
  WFWorkflowInputContentItemClasses: [],
  WFWorkflowOutputContentItemClasses: [],
  WFWorkflowHasShortcutInputVariables: false,
  WFWorkflowHasOutputFallback: false,
  WFWorkflowIsDisabledOnLockScreen: false,
}) satisfies Value;

export const rings = shortcut(ringsSteps(), whenToRing, [whichFolder]);
export const pause = shortcut(pauseSteps(), whenToPause, [whichFolder, whichApp]);
