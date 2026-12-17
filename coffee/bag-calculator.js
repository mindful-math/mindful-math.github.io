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
  const control = document.getElementById('bag-size-control');
  const panel = document.getElementById('bag-calculator');
  const toggle = document.getElementById('bag-calculator-toggle');
  let pinned = false, closeTimer;
  function positionCalculator() {
    if (panel.hidden) return;
    const margin = 12, viewportWidth = document.documentElement.clientWidth;
    panel.style.maxWidth = `${viewportWidth - margin * 2}px`;
    const anchor = control.getBoundingClientRect(), box = panel.getBoundingClientRect();
    const left = Math.max(margin, Math.min(anchor.right - box.width, viewportWidth - box.width - margin));
    const below = anchor.bottom + 8;
    const top = below + box.height <= window.innerHeight - margin ? below :
      anchor.top - box.height - 8 >= margin ? anchor.top - box.height - 8 :
        Math.max(margin, window.innerHeight - box.height - margin);
    panel.style.left = `${left}px`; panel.style.top = `${top}px`;
  }
  function showCalculator() {
    clearTimeout(closeTimer); panel.hidden = false; toggle.setAttribute('aria-expanded','true'); positionCalculator();
  }
  function hideCalculator(restoreFocus = false) {
    clearTimeout(closeTimer); pinned = false; panel.hidden = true; toggle.setAttribute('aria-expanded','false');
    if (restoreFocus) toggle.focus({preventScroll:true});
  }
  control.addEventListener('mouseenter', () => {
    if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) showCalculator();
  });
  control.addEventListener('mouseleave', () => {
    closeTimer = setTimeout(() => {
      if (!pinned && !panel.contains(document.activeElement)) hideCalculator();
    }, 200);
  });
  control.addEventListener('focusout', () => setTimeout(() => {
    if (!control.contains(document.activeElement)) hideCalculator();
  }, 0));
  toggle.addEventListener('click', () => {
    if (!panel.hidden && pinned) hideCalculator();
    else {pinned = true; showCalculator();}
  });
  document.getElementById('close-bag-calculator').addEventListener('click', () => hideCalculator(true));
  document.addEventListener('pointerdown', event => {if (!control.contains(event.target)) hideCalculator();});
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden) {event.preventDefault(); hideCalculator(panel.contains(document.activeElement));}
  });
  document.getElementById('roaster-filters').addEventListener('toggle', event => {if (!event.target.open) hideCalculator();});
  window.addEventListener('resize', positionCalculator);
  window.addEventListener('scroll', positionCalculator, true);
  let budget = null;
  const format = value => value.toLocaleString(undefined, {maximumFractionDigits:1});
  function calculate() {
    budget = beanBudget(cups.valueAsNumber, dose.valueAsNumber, days.valueAsNumber);
    apply.disabled = budget == null || budget < 0.1;
    document.getElementById('bag-budget').textContent = budget == null ?
      'Enter cups per day (zero or more), a positive dose and a positive shelf life.' :
      `${format(budget)}g over ${format(days.valueAsNumber)} days`;
    positionCalculator();
  }
  for (const input of [cups, dose, days]) input.addEventListener('input', calculate);
  apply.addEventListener('click', () => {
    if (budget == null || budget < 0.1) return;
    const op = document.getElementById('weight-op'), weight = document.getElementById('weight-g');
    op.value = 'lte';
    weight.value = String(Math.floor(budget * 10) / 10);
    op.dispatchEvent(new Event('change', {bubbles:true}));
    weight.dispatchEvent(new Event('input', {bubbles:true}));
    hideCalculator();
    document.getElementById('count').scrollIntoView({block:'center', behavior:'smooth'});
  });
  calculate();
}
