import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { URGENT_FROM, pressureOfRating, urgencyWords } from '../../src/core/urgency.ts';

const RATINGS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

describe('pressureOfRating', () => {
  it('rises with the rating, in small steps up to 5 and wide ones above it', () => {
    assert.deepEqual(RATINGS.map(pressureOfRating), [2, 4, 6, 8, 10, 30, 50, 70, 90, 100]);
  });

  it('brings a rating outside 1 to 10 back into range, and rounds one in between', () => {
    assert.equal(pressureOfRating(0), pressureOfRating(1));
    assert.equal(pressureOfRating(-3), pressureOfRating(1));
    assert.equal(pressureOfRating(11), pressureOfRating(10));
    assert.equal(pressureOfRating(6.6), pressureOfRating(7));
  });

  it('is that of a 5 for something that is not a number', () => {
    assert.equal(pressureOfRating(Number.NaN), pressureOfRating(5));
  });
});

describe('urgencyWords', () => {
  it('says each rating in words of time', () => {
    assert.deepEqual(RATINGS.map(urgencyWords), [
      'No rush',
      'No rush',
      'This month',
      'This month',
      'This week',
      'This week',
      'In a day or two',
      'In a day or two',
      'Today',
      'Today',
    ]);
  });

  it('has words for a rating outside 1 to 10 too', () => {
    assert.equal(urgencyWords(0), 'No rush');
    assert.equal(urgencyWords(11), 'Today');
    assert.equal(urgencyWords(Number.NaN), 'This week');
  });
});

describe('URGENT_FROM', () => {
  it('is where the words turn from this week to the next days', () => {
    assert.equal(urgencyWords(URGENT_FROM - 1), 'This week');
    assert.equal(urgencyWords(URGENT_FROM), 'In a day or two');
  });
});
