import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';

import { MemoryFiles } from '../../src/store/memoryfiles.ts';
import { UnderWay } from '../../src/store/underway.ts';
import { testEveryFiles } from './everyfiles.ts';

/** Lets time go by in small steps, so that what one step sets off has its turn before the next. */
async function pass(milliseconds: number): Promise<void> {
  for (let passed = 0; passed < milliseconds; passed += 10) {
    mock.timers.tick(10);
    await new Promise((resolve) => setImmediate(resolve));
  }
}

const taking = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

/** Begins to wait, and says from then on whether all is quiet. */
function waitFor(underWay: UnderWay): () => boolean {
  let isQuiet = false;
  void underWay.quiet().then(() => (isQuiet = true));
  return () => isQuiet;
}

describe('files that are counted', () => {
  testEveryFiles((texts) => new UnderWay().counted(new MemoryFiles(texts)));
});

describe('waiting until all is quiet', () => {
  beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'] }));
  afterEach(() => mock.timers.reset());

  it('takes a moment when nothing is under way', async () => {
    const isQuiet = waitFor(new UnderWay());
    await pass(60);
    assert.equal(isQuiet(), true);
  });

  it('lasts as long as a file is being written', async () => {
    const files = new MemoryFiles();
    const underWay = new UnderWay();
    files.change = () => taking(1000).then(() => null);
    void underWay.counted(files).change('a.md', () => 'A');
    const isQuiet = waitFor(underWay);
    await pass(1000);
    assert.equal(isQuiet(), false);
    await pass(100);
    assert.equal(isQuiet(), true);
  });

  it('lasts through what one save leads to, also when that begins a little later and is over at once', async () => {
    const underWay = new UnderWay();
    const saveOneAfterTheOther = async () => {
      await underWay.count(taking(100));
      await taking(20);
      await underWay.count(taking(0));
      await taking(40);
      await underWay.count(taking(200));
    };
    void saveOneAfterTheOther();
    const isQuiet = waitFor(underWay);
    await pass(350);
    assert.equal(isQuiet(), false);
    await pass(150);
    assert.equal(isQuiet(), true);
  });

  it('is not held up by what fails', async () => {
    const underWay = new UnderWay();
    await assert.rejects(underWay.count(Promise.reject(new Error('The file is locked.'))));
    const isQuiet = waitFor(underWay);
    await pass(110);
    assert.equal(isQuiet(), true);
  });

  it('ends after five seconds, whatever is still under way', async () => {
    const underWay = new UnderWay();
    void underWay.count(new Promise(() => undefined));
    const isQuiet = waitFor(underWay);
    await pass(4900);
    assert.equal(isQuiet(), false);
    await pass(200);
    assert.equal(isQuiet(), true);
  });
});
