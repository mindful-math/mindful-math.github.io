const {test} = require('node:test');
const assert = require('node:assert/strict');
const {beanBudget} = require('../coffee/bag-calculator.js');

test('bean budget uses the editable dose, cups and shelf life', () => {
  assert.equal(beanBudget(2,18,14),504);
  assert.equal(beanBudget(1.5,15,10),225);
  assert.equal(beanBudget(0,12,14),0);
});

test('empty, negative and nonfinite inputs never produce a bag recommendation', () => {
  for (const input of [[NaN,12,14],[-1,12,14],[2,0,14],[2,12,0],[2,12,-1],[Infinity,12,14],[Number.MAX_VALUE,12,14]]) {
    assert.equal(beanBudget(...input),null);
  }
});
