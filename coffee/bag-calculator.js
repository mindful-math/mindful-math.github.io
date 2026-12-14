"use strict";

function beanBudget(cups, dose, days) {
  if (![cups, dose, days].every(Number.isFinite) || cups < 0 || dose <= 0 || days <= 0) return null;
  const grams = cups * dose * days;
  return Number.isFinite(grams) ? grams : null;
}
if (typeof module !== 'undefined') module.exports = {beanBudget};

if (typeof document !== 'undefined') {
  const cups = document.getElementById('cups-per-day');
  const dose = document.getElementById('dose-per-cup');
  const days = document.getElementById('bean-shelf-life');
  const apply = document.getElementById('apply-bag-budget');
  let budget = null;
  const format = value => value.toLocaleString(undefined, {maximumFractionDigits:1});
  function calculate() {
    budget = beanBudget(cups.valueAsNumber, dose.valueAsNumber, days.valueAsNumber);
    apply.disabled = budget == null || budget < 0.1;
    document.getElementById('bag-budget').textContent = budget == null ?
      'Enter cups per day (zero or more), a positive dose and a positive shelf life.' :
      `${format(budget)}g over ${format(days.valueAsNumber)} days`;
  }
  for (const input of [cups, dose, days]) input.addEventListener('input', calculate);
  apply.addEventListener('click', () => {
    if (budget == null || budget < 0.1) return;
    const op = document.getElementById('weight-op'), weight = document.getElementById('weight-g');
    op.value = 'lte';
    weight.value = String(Math.floor(budget * 10) / 10);
    op.dispatchEvent(new Event('change', {bubbles:true}));
    weight.dispatchEvent(new Event('input', {bubbles:true}));
    document.getElementById('count').scrollIntoView({block:'center', behavior:'smooth'});
  });
  calculate();
}
