import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { nextNoteText } from '../../src/core/next.ts';
import { WAITING } from '../../tools/shortcut/pause.ts';
import { propertyList } from '../../tools/shortcut/plist.ts';
import { END } from '../../tools/shortcut/rings.ts';
import { pause, rings } from '../../tools/shortcut/shortcut.ts';
import { IS } from '../../tools/shortcut/words.ts';

const stepsOf = (shortcut: typeof rings) =>
  shortcut.WFWorkflowActions.map(({ WFWorkflowActionIdentifier, WFWorkflowActionParameters }) => ({
    action: WFWorkflowActionIdentifier,
    fields: WFWorkflowActionParameters,
  }));

type Step = ReturnType<typeof stepsOf>[number];

/** Every value that stands under this key, however deep. */
function under(key: string, value: unknown): unknown[] {
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([name, inner]) => [...(name === key ? [inner] : []), ...under(key, inner)]);
}

describe('the shortcut “Focus rings”', () => {
  const steps = stepsOf(rings);

  it('reads what Focus writes: these fields of these rings', () => {
    assert.deepEqual([...new Set(under('DictionaryKey', steps))].sort(), ['alarm', 'link', 'rings', 'title', 'when']);
  });

  it('reads the list and leaves the receipt beside it', () => {
    const files = steps.flatMap(({ fields }) => [fields['WFGetFilePath'], fields['WFName']]).filter((name) => /\.json$/.test(String(name)));
    assert.deepEqual(files, ['rings.json', 'rings-set.json', 'rings-set.json']);
  });

  it('knows a whole list from one that was cut off anywhere', () => {
    const ring = { when: '2026-12-29 09:00', title: 'Write the letter: Open the folder', alarm: true, link: 'obsidian://focus?ring=1f3a9c07' };
    for (const list of [JSON.stringify({ about: 'Focus', rings: [ring, ring] }, null, 2), '{"rings":[]}\n']) {
      assert.match(list, new RegExp(END));
      const cut = Array.from(list.trimEnd(), (_, length) => list.slice(0, length));
      assert.deepEqual(cut.filter((part) => new RegExp(END).test(part)), []);
    }
  });

  it('stops before it touches a reminder when there is no whole list', () => {
    const at = (name: string): number => steps.findIndex(({ action }) => action.endsWith(name));
    assert.ok(at('.exit') < at('.addnewreminder') && at('.exit') < at('.setters.reminders'));
  });

  it('waits only on a Mac, and before it reads the list', () => {
    const waits = steps.flatMap(({ action }, at) => (action.endsWith('.delay') ? [at] : []));
    const [wait] = waits as [number];
    const [model, question, , end] = steps.slice(wait - 2, wait + 2) as [Step, Step, Step, Step];
    assert.equal(waits.length, 1);
    assert.equal(model.fields['WFDeviceDetail'], 'Device Model');
    assert.deepEqual(under('OutputUUID', question.fields), [model.fields['UUID']]);
    assert.deepEqual([question.fields['WFCondition'], question.fields['WFConditionalActionString']], [IS, 'Mac']);
    assert.deepEqual([question.fields['WFControlFlowMode'], end.fields['WFControlFlowMode']], [0, 2]);
    assert.ok(wait < steps.findIndex(({ fields }) => fields['WFGetFilePath'] === 'rings.json'));
  });
});

describe('the shortcut “Focus pause”', () => {
  const steps = stepsOf(pause);
  const found = (note: string): string | undefined => new RegExp(WAITING).exec(note)?.[0];

  it('shows the title and the step, without the link', () => {
    const next = { title: 'Für “Mum” 🎂 (cake) [1/2]', step: 'Open the recipe.' };
    assert.equal(found(nextNoteText(next)), 'Für “Mum” 🎂 (cake) [1/2]\n\nFirst: Open the recipe.');
  });

  it('finds nothing to show when nothing is waiting', () => {
    assert.equal(found(nextNoteText(null)), undefined);
  });

  it('finds nothing to show in a note that was cut off anywhere', () => {
    const note = nextNoteText({ title: 'Pay the rent', step: 'Open the bank.' }).trimEnd();
    assert.deepEqual(Array.from(note, (_, length) => found(note.slice(0, length))).filter(Boolean), []);
  });

  it('ends without a word before the pause when it found nothing', () => {
    const actions = steps.map(({ action }) => action);
    const end = actions.lastIndexOf('is.workflow.actions.exit');
    assert.ok(actions.indexOf('is.workflow.actions.text.match') < end && end < actions.indexOf('is.workflow.actions.choosefrommenu'));
  });

  it('opens Focus for “Go there”, and does nothing for “Carry on”', () => {
    const menu = steps.slice(steps.findIndex(({ action }) => action.endsWith('.choosefrommenu')));
    assert.deepEqual(menu.map(({ action, fields }) => fields['WFMenuItemTitle'] ?? fields['WFInput'] ?? action), [
      'is.workflow.actions.choosefrommenu', 'Go there', 'obsidian://focus', 'Carry on', 'is.workflow.actions.choosefrommenu',
    ]);
  });

  it('looks first of all whether it has to be quiet', () => {
    const files = steps.map(({ fields }) => fields['WFGetFilePath']);
    const [quiet] = steps.flatMap(({ action }, at) => (action.endsWith('.exit') ? [at] : [])) as [number];
    assert.ok(files.indexOf('pause.txt') < quiet && quiet < files.indexOf('next.md'));
  });

  it('writes until when it is quiet, before the pause comes up and only when it does', () => {
    const actions = steps.map(({ action }) => action);
    const saved = actions.indexOf('is.workflow.actions.documentpicker.save');
    assert.ok(actions.lastIndexOf('is.workflow.actions.exit') < saved && saved < actions.indexOf('is.workflow.actions.choosefrommenu'));
  });

  it('writes nothing else', () => {
    const written = steps.flatMap(({ action }, at) => (/save|append|create/.test(action) ? [steps[at - 1]!.fields['WFName']] : []));
    assert.deepEqual(written, ['pause.txt']);
  });

  it('asks which app it is for', () => {
    const [automation] = pause.WFWorkflowTriggers as [{ WFTriggerUUID: string }];
    const asked = pause.WFWorkflowImportQuestions.find((question) => under('TriggerUUID', question).includes(automation.WFTriggerUUID));
    assert.deepEqual(under('ParameterKey', asked), ['WFSelectedApps']);
  });
});

for (const [name, shortcut] of Object.entries({ 'Focus rings': rings, 'Focus pause': pause })) {
  describe(`each shortcut: “${name}”`, () => {
    const steps = stepsOf(shortcut);

    it('puts into a step only what an earlier one has made', () => {
      const made = new Set<unknown>();
      for (const { action, fields } of steps) {
        for (const needed of under('OutputUUID', fields)) assert.ok(made.has(needed), `${action} needs what comes later`);
        made.add(fields['UUID']);
      }
    });

    it('ends every block that it begins, the last one first', () => {
      const open: unknown[] = [];
      for (const { fields } of steps) {
        if (fields['WFControlFlowMode'] === 0) open.push(fields['GroupingIdentifier']);
        if (fields['WFControlFlowMode'] === 2) assert.equal(open.pop(), fields['GroupingIdentifier']);
      }
      assert.deepEqual(open, []);
    });

    it('asks for the one folder that it reads from and writes to', () => {
      const [question] = shortcut.WFWorkflowImportQuestions as [{ ActionIndex: number; ParameterKey: string }];
      const asked = steps[question.ActionIndex]!;
      const others = steps.flatMap(({ fields }) => [fields['WFFile'], fields['WFFolder']]).filter(Boolean);
      assert.equal(asked.fields[question.ParameterKey], undefined);
      assert.deepEqual([...new Set(under('OutputUUID', others))], [asked.fields['UUID']]);
    });
  });
}

describe('a property list', () => {
  it('keeps the signs that mean something in XML', () => {
    assert.match(propertyList({ 'a<b': 'Tea & cake' }), /<key>a&lt;b<\/key><string>Tea &amp; cake<\/string>/);
  });
});
