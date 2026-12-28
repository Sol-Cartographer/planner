import type { Value } from './plist.ts';
import { ringsSteps } from './steps.ts';
import { numberFor } from './words.ts';

/** When the phone runs it by itself. Somebody who adds the shortcut finds both switched off, and has to switch them on. */
const automations: Value[] = [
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

/** What the phone asks when somebody adds the shortcut. The answer goes into the first step. */
const question: Value = {
  Category: 'Parameter', ActionIndex: 0, ParameterKey: 'WFFile', Text: 'Which folder does Focus keep its notes in?',
};

export const shortcut = {
  WFWorkflowActions: ringsSteps().all,
  WFWorkflowTriggers: automations,
  WFWorkflowImportQuestions: [question],
  WFWorkflowIcon: { WFWorkflowIconStartColor: 4282601983, WFWorkflowIconGlyphNumber: 59775 },
  WFWorkflowClientVersion: '5206.0.6',
  WFWorkflowMinimumClientVersion: 900,
  WFWorkflowMinimumClientVersionString: '900',
  WFWorkflowTypes: [],
  WFQuickActionSurfaces: [],
  WFWorkflowInputContentItemClasses: [],
  WFWorkflowOutputContentItemClasses: [],
  WFWorkflowHasShortcutInputVariables: false,
  WFWorkflowHasOutputFallback: false,
} satisfies Value;
