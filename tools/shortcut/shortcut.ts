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

/** What the phone asks when somebody adds the shortcut; the answer goes into the first step. The blue word is Apple's own folder, “Shortcuts”. */
const question: Value = {
  Category: 'Parameter', ActionIndex: 0, ParameterKey: 'WFFile', Text: 'Tap the blue word, and choose the folder where Focus keeps its notes.',
};

/** A ring with a dot in it, in orange, as Focus has it. */
const icon: Value = { WFWorkflowIconGlyphNumber: 59849, WFWorkflowIconStartColor: 0xfd6631ff };

export const shortcut = {
  WFWorkflowActions: ringsSteps(),
  WFWorkflowTriggers: automations,
  WFWorkflowImportQuestions: [question],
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
} satisfies Value;
