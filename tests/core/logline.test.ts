import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { plainLogLine } from '../../src/core/logline.ts';

describe('plainLogLine', () => {
  it('leaves plain words exactly as they are', () => {
    const line = '10:42 started “Reply to the landlord” · 5 min (really?) [sic] a_b *c*';
    assert.equal(plainLogLine(line), line);
  });

  describe('links', () => {
    it('writes a wikilink as the name of its note', () => {
      assert.equal(plainLogLine('10:42 started “Pay [[Rent]]”'), '10:42 started “Pay Rent”');
    });

    it('writes a wikilink with an alias as the words it shows', () => {
      assert.equal(plainLogLine('started “Call [[People/Sam Okafor|Sam]] back”'), 'started “Call Sam back”');
    });

    it('falls back to the note when the alias is blank', () => {
      assert.equal(plainLogLine('see [[Rent|]]'), 'see Rent');
    });

    it('writes an embed as the name of its note, so the log never pulls a note in', () => {
      assert.equal(plainLogLine('finished “Read ![[Lease]]”'), 'finished “Read Lease”');
      assert.equal(plainLogLine('![[Lease|the lease]]'), 'the lease');
    });

    it('writes a Markdown link as its text', () => {
      assert.equal(plainLogLine('started “Fill in [the form](https://example.com/form?a=1)”'), 'started “Fill in the form”');
    });

    it('writes an embedded picture as its text', () => {
      assert.equal(plainLogLine('look at ![the plan](plan.png)'), 'look at the plan');
    });

    it('handles several links in one line', () => {
      assert.equal(plainLogLine('[[A]] then [[B|bee]] then [c](d)'), 'A then bee then c');
    });

    it('leaves no link behind when links are nested', () => {
      assert.equal(plainLogLine('[[[[Rent]]]]'), 'Rent');
      assert.equal(plainLogLine('[[[Rent]]](x)'), 'Rent');
    });

    it('leaves brackets that are not a link alone', () => {
      assert.equal(plainLogLine('[[half open and [x] done (ish)'), '[[half open and [x] done (ish)');
    });
  });

  describe('tags', () => {
    it('puts a backslash before a tag, so it shows as written and is not a tag', () => {
      assert.equal(plainLogLine('started “Tidy #home”'), 'started “Tidy \\#home”');
    });

    it('escapes a tag at the very start', () => {
      assert.equal(plainLogLine('#errand first'), '\\#errand first');
    });

    it('escapes nested tags, tags in other scripts and tags that only start with digits', () => {
      assert.equal(plainLogLine('a #home/garden b #café c #2026-plan'), 'a \\#home/garden b \\#café c \\#2026-plan');
    });

    it('leaves a number alone: #42 is not a tag', () => {
      assert.equal(plainLogLine('fixed #42 and #7.'), 'fixed #42 and #7.');
    });

    it('leaves alone a # that cannot start a tag', () => {
      assert.equal(plainLogLine('C# and a#b and # alone and #!'), 'C# and a#b and # alone and #!');
    });

    it('escapes the tag a link to a heading would leave behind', () => {
      assert.equal(plainLogLine('see [[#Plan]] and [[Rent#Plan]]'), 'see \\#Plan and Rent#Plan');
    });

    it('does not escape twice', () => {
      assert.equal(plainLogLine(plainLogLine('Tidy #home')), 'Tidy \\#home');
    });
  });

  describe('whitespace', () => {
    it('makes one line of several, with single spaces', () => {
      assert.equal(plainLogLine('  renew the gym\n\n  or\tcancel   it  '), 'renew the gym or cancel it');
    });

    it('still sees a tag after a line break', () => {
      assert.equal(plainLogLine('one\n#two'), 'one \\#two');
    });

    it('closes up the space an alias carried', () => {
      assert.equal(plainLogLine('call [[Sam Okafor| Sam ]] back'), 'call Sam back');
    });
  });
});
