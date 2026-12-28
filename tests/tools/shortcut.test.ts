import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { propertyList } from '../../tools/shortcut/plist.ts';
import { shortcut } from '../../tools/shortcut/shortcut.ts';
import { END } from '../../tools/shortcut/steps.ts';

const steps = shortcut.WFWorkflowActions.map(({ WFWorkflowActionIdentifier, WFWorkflowActionParameters }) => ({
  action: String(WFWorkflowActionIdentifier),
  fields: WFWorkflowActionParameters as Record<string, unknown>,
}));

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

  it('asks for the folder that its first step gives to the others', () => {
    const [question] = shortcut.WFWorkflowImportQuestions as [{ ActionIndex: number; ParameterKey: string }];
    const folder = steps[question.ActionIndex]!;
    assert.deepEqual([folder.action, question.ParameterKey], ['is.workflow.actions.file', 'WFFile']);
    assert.equal(under('OutputUUID', steps.find(({ fields }) => 'WFFolder' in fields)?.fields['WFFolder'])[0], folder.fields['UUID']);
  });
});

describe('a property list', () => {
  it('keeps the signs that mean something in XML', () => {
    assert.match(propertyList({ 'a<b': 'Tea & cake', yes: true, count: 3 }), /<key>a&lt;b<\/key><string>Tea &amp; cake<\/string><key>yes<\/key><true\/>/);
  });
});
