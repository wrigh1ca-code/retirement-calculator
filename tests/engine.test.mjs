// Run with: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import { lifeExpectancyAge } from '../js/assumptions.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} expected ${b} ± ${tol}, got ${a}`);

test('full retirement age and claiming factors', () => {
  assert.equal(E.fraMonths(1960), 804);
  assert.equal(E.fraMonths(1957), 66 * 12 + 6);
  near(E.claimFactor(62, 1980), 0.70, 1e-9, 'claim at 62');
  near(E.claimFactor(67, 1980), 1.00, 1e-9, 'claim at FRA');
  near(E.claimFactor(70, 1980), 1.24, 1e-9, 'claim at 70');
  near(E.claimFactor(65, 1980), 1 - 24 * 5 / 900, 1e-9, 'claim at 65');
});

test('PIA formula uses 2026 bend points', () => {
  near(E.piaFromAime(1000), 900, 1e-9);
  near(E.piaFromAime(7749), 0.9 * 1286 + 0.32 * (7749 - 1286), 1e-9);
  near(E.piaFromAime(10000), 0.9 * 1286 + 0.32 * (7749 - 1286) + 0.15 * (10000 - 7749), 1e-9);
});

test('federal tax brackets (2026 single)', () => {
  near(E.bracketTax(12400), 1240, 1e-6);
  near(E.bracketTax(50400), 5800, 1e-6);
  near(E.bracketTax(80000), 12312, 1e-6);
});

test('life table lookup', () => {
  assert.equal(lifeExpectancyAge(45, 'female'), 83);
  assert.equal(lifeExpectancyAge(65, 'male'), 83);
});

test('on-track income exactly uses up savings (average markets)', () => {
  const inp = E.defaultInputs();
  const pr = E.project(inp);
  near(pr.path.at(-1).bal, 0, 1, 'ending balance');
  assert.ok(pr.k > 0);
});

test('legacy goal is left at the end', () => {
  const inp = { ...E.defaultInputs(), legacy: 100000 };
  const pr = E.project(inp);
  near(pr.path.at(-1).bal, 100000, 1, 'ending balance equals legacy');
});

test('saving the "extra needed" amount closes the gap', () => {
  const inp = E.defaultInputs();
  const pr = E.project(inp);
  assert.ok(pr.gap < 0 && pr.extraNeeded > 0);
  const pr2 = E.project(inp, { extra: pr.extraNeeded });
  near(pr2.k, inp.goal, 1, 'income with extra savings');
});

test('more savings never lowers the chance of reaching the goal', () => {
  const inp = E.defaultInputs();
  const pr = E.project(inp);
  const a = E.simulate(inp, { proj: pr, paths: 800, seed: 1 }).pGoal;
  const b = E.simulate(inp, { proj: pr, paths: 800, seed: 1, extra: 5000 }).pGoal;
  assert.ok(b >= a, `${b} >= ${a}`);
});

test('Social Security cut lowers income', () => {
  const inp = E.defaultInputs();
  const full = E.project(inp).k;
  const cut = E.project(inp, { ssCut: true }).k;
  assert.ok(cut < full);
});

test('frozen pension without COLA: 1.5% x 8 x $70k = $8,400 nominal', () => {
  const inp = E.defaultInputs();
  const real67 = E.pensionRealAt(inp, 67);
  near(real67 * E.inflationFactor(67 - 45), 8400, 0.01);
});

test('401(k) contributions are capped at the IRS limit', () => {
  const inp = E.defaultInputs();
  inp.salary = 400000; inp.contrib.pct = 0.2;
  const pr = E.project(inp);
  assert.ok(pr.limitHit);
  assert.ok(pr.pre[0].emp <= 24500 + 1e-6);
});
