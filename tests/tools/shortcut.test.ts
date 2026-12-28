import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { propertyList } from '../../tools/shortcut/plist.ts';
import { shortcut } from '../../tools/shortcut/shortcut.ts';
import { END } from '../../tools/shortcut/steps.ts';
import { IS } from '../../tools/shortcut/words.ts';

const steps = shortcut.WFWorkflowActions.map(({ WFWorkflowActionIdentifier, WFWorkflowActionParameters }) => ({
  action: WFWorkflowActionIdentifier,
  fields: WFWorkflowActionParameters,
}));

type Step = (typeof steps)[number];

/** Every value that stands under this key, however deep. */
function under(key: string, value: unknown): unknown[] {
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([name, inner]) => [...(name === key ? [inner] : []), ...under(key, inner)]);
}

describe('the shortcut “Focus rings”', () => {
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

describe('a property list', () => {
  it('keeps the signs that mean something in XML', () => {
    assert.match(propertyList({ 'a<b': 'Tea & cake' }), /<key>a&lt;b<\/key><string>Tea &amp; cake<\/string>/);
  });
});
