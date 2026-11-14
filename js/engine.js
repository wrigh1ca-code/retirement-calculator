// Retirement projection engine. Pure functions, no DOM.
// Everything is computed in REAL terms (today's dollars). Multiply by inflationFactor(year) for future dollars.

import { PLAN_YEAR, ECON, SOCIAL_SECURITY as SS, LIMITS, TAX, ASSETS, MIXES, RETIREMENT_MIX, COSTS, lifeExpectancyAge } from './assumptions.js';

export const ACCOUNT_TYPES = {
  '401k':      { label: '401(k) / 403(b)', tax: 'pretax' },
  'roth401k':  { label: 'Roth 401(k) / 403(b)', tax: 'roth' },
  '457':       { label: '457(b) / TSP', tax: 'pretax' },
  'tradIRA':   { label: 'Traditional IRA', tax: 'pretax' },
  'rothIRA':   { label: 'Roth IRA', tax: 'roth' },
  'hsa':       { label: 'HSA', tax: 'roth' },
  'brokerage': { label: 'Brokerage account', tax: 'taxable' },
  'cash':      { label: 'Cash savings', tax: 'taxable' },
  'other':     { label: 'Other savings', tax: 'taxable' },
};

export const STREAM_TYPES = {
  rental:   { label: 'Rental income', taxable: true },
  parttime: { label: 'Part-time work', taxable: true },
  annuity:  { label: 'Annuity', taxable: true },
  royalties:{ label: 'Royalties', taxable: true },
  business: { label: 'Business income', taxable: true },
  spousePension: { label: 'Spouse’s pension', taxable: true },
  other:    { label: 'Other income', taxable: true },
};

export function defaultInputs() {
  return {
    household: 'single',
    state: '',
    stateTaxRate: null,
    age: 45, sex: 'female', retireAge: 67, cushion: 8,
    salary: 95000, raise: 0.035,
    goal: 96700, spending: 'steady',
    accounts: [
      { id: 'a1', type: '401k', balance: 122000 },
      { id: 'a2', type: 'roth401k', balance: 20000 },
      { id: 'a3', type: 'rothIRA', balance: 23000 },
      { id: 'a4', type: 'brokerage', balance: 15000 },
    ],
    contrib: { mode: 'pct', pct: 0.06, dollar: 5700, type: 'pretax', hasMatch: true, matchRate: 0.5, matchUpTo: 0.06 },
    invest: { mode: 'preset', preset: 'balanced', stocks: 60, bonds: 40, cash: 0, retirement: 'conservative', fee: 0.002 },
    equity: { has: false, rsuVested: 0, rsuUnvested: 0, price: 0, vestYears: 4, grantsPerYear: 0, options: 0, strike: 0, optionType: 'unknown', treatment: 'sell' },
    ss: { mode: 'estimate', yearsWorked: 23, statementMonthly: 0, claimAge: 67, cut: false },
    pension: { has: true, kind: 'formula', multiplier: 0.015, years: 8, avgPay: 70000, stillWorking: false, cola: false, startAge: 67, monthly: 0 },
    streams: [ { id: 's1', type: 'rental', amount: 6000, startAge: 67, endAge: 0, inflation: true } ],
    events: [],
    health: { profile: 'typical', ltc: false, pre65: COSTS.healthPre65 },
    home: { hasMortgage: true, payoffAge: 62, payment: 1600, equityAs: 'reserve' },
    legacy: 0,
    _example: true,
  };
}

// ---------- small helpers
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
export const inflationFactor = (years) => Math.pow(1 + ECON.inflation, years);
export function planAge(inp) { return clamp(lifeExpectancyAge(inp.age, inp.sex) + Number(inp.cushion || 0), Math.max(inp.retireAge + 1, 70), 110); }
export function birthYear(inp) { return PLAN_YEAR - inp.age; }

export function fraMonths(by) {          // full retirement age in months
  if (by <= 1937) return 65 * 12;
  if (by <= 1942) return 65 * 12 + (by - 1937) * 2;
  if (by <= 1954) return 66 * 12;
  if (by <= 1959) return 66 * 12 + (by - 1954) * 2;
  return 67 * 12;
}
export function claimFactor(claimAge, by) {
  const m = Math.round(claimAge * 12) - fraMonths(by);
  if (m < 0) { const e = -m; return 1 - (Math.min(e, 36) * 5 / 9 + Math.max(e - 36, 0) * 5 / 12) / 100; }
  return 1 + Math.min(m, 70 * 12 - fraMonths(by)) * (2 / 3) / 100;
}
export function piaFromAime(aime, b1 = SS.bend1, b2 = SS.bend2) {
  return 0.9 * Math.min(aime, b1) + 0.32 * clamp(aime - b1, 0, b2 - b1) + 0.15 * Math.max(aime - b2, 0);
}

function mixStats(w) {
  const s = w.stocks / 100, b = w.bonds / 100, c = w.cash / 100;
  const r = s * ASSETS.stocks.r + b * ASSETS.bonds.r + c * ASSETS.cash.r;
  const v = Math.pow(s * ASSETS.stocks.sd, 2) + Math.pow(b * ASSETS.bonds.sd, 2) + Math.pow(c * ASSETS.cash.sd, 2)
          + 2 * s * b * ASSETS.corrStocksBonds * ASSETS.stocks.sd * ASSETS.bonds.sd;
  return { r, sd: Math.sqrt(v) };
}
function targetDateMix(a) { const st = clamp(120 - a, 30, 90); return { stocks: st, bonds: 100 - st, cash: 0 }; }
export function currentMix(inv) {
  if (inv.mode === 'preset') return MIXES[inv.preset] || MIXES.balanced;
  if (inv.mode === 'custom') { const t = (inv.stocks + inv.bonds + inv.cash) || 1; return { stocks: inv.stocks * 100 / t, bonds: inv.bonds * 100 / t, cash: inv.cash * 100 / t }; }
  return null; // target-date: age-dependent
}
// real geometric return and sd for a given age
export function returnAt(inp, a, retired) {
  const inv = inp.invest;
  let w;
  if (retired && inv.retirement === 'conservative') w = RETIREMENT_MIX;
  else if (inv.mode === 'targetDate' || (retired && inv.retirement === 'targetDate')) w = targetDateMix(a);
  else w = currentMix(inv) || targetDateMix(a);
  const st = mixStats(w);
  const nominal = st.r - (inv.fee || 0);
  return { geo: (1 + nominal) / (1 + ECON.inflation) - 1, sd: st.sd, nominal };
}
export function expectedNominalReturn(inp) { return returnAt(inp, inp.age, false).nominal; }

// ---------- Social Security
export function ssPiaReal(inp) {
  // Real (today's $) monthly PIA at full retirement age.
  if (inp.ss.mode === 'statement' && inp.ss.statementMonthly > 0) return inp.ss.statementMonthly;
  const g = (1 + ECON.inflation) * (1 + ECON.awiRealGrowth) - 1;     // nominal AWI growth
  const rNow = Math.min(inp.salary, SS.wageBase) / ECON.awi2026;     // earnings as a multiple of the average wage
  const ratios = [];
  const worked = clamp(Math.round(inp.ss.yearsWorked || 0), 0, 50);
  for (let k = 1; k <= worked; k++) ratios.push(rNow / Math.pow(1 + ECON.careerRealGrowth, k));
  const workYears = Math.max(0, Math.min(inp.retireAge, 70) - inp.age);
  for (let t = 0; t < workYears; t++) {
    const a = inp.age + t;
    const sNom = inp.salary * Math.pow(1 + inp.raise, t);
    const wbNom = SS.wageBase * Math.pow(1 + g, t);
    const idxYears = Math.min(t, Math.max(0, 60 - inp.age));          // indexed to the year you turn 60
    const awiIdx = ECON.awi2026 * Math.pow(1 + g, idxYears);
    ratios.push(Math.min(sNom, wbNom) / awiIdx);
    if (a + 1 >= 70) break;
  }
  ratios.sort((x, y) => y - x);
  const top = ratios.slice(0, 35);
  const aimeToday = top.reduce((s, x) => s + x, 0) / 35 * ECON.awi2026 / 12;
  const pia = piaFromAime(aimeToday);
  // Conservative: like SSA statements, express the benefit at today's wage levels. (SSA's own projections
  // let benefits grow with real wages until 62; set ECON.ssRealWageGrowth = true to do the same.)
  const yrsTo62 = Math.max(0, 62 - inp.age);
  return pia * (ECON.ssRealWageGrowth ? Math.pow(1 + ECON.awiRealGrowth, yrsTo62) : 1);
}
export function effectiveClaimAge(inp) { return clamp(Math.max(inp.ss.claimAge || 67, Math.min(inp.retireAge, 70), 62), 62, 70); }
export function ssAnnualAt(inp, claimAge) { return ssPiaReal(inp) * 12 * claimFactor(claimAge, birthYear(inp)); }

// ---------- Pension
export function pensionRealAt(inp, a) {
  const p = inp.pension;
  if (!p.has) return 0;
  const start = p.startAge || inp.retireAge;
  if (a < start) return 0;
  let nominalAtStart, quotedYearsFromNow;
  if (p.kind === 'amount') { nominalAtStart = (p.monthly || 0) * 12; quotedYearsFromNow = start - inp.age; }
  else {
    let years = p.years || 0, avg = p.avgPay || 0;
    if (p.stillWorking) {
      const yrs = Math.max(0, Math.min(inp.retireAge, start) - inp.age);
      years += yrs;
      avg = inp.salary * Math.pow(1 + inp.raise, Math.max(0, yrs - 2)); // ~ average of final 3 years
    }
    nominalAtStart = (p.multiplier || 0) * years * avg;
    quotedYearsFromNow = start - inp.age;
  }
  const realAtStart = nominalAtStart / inflationFactor(Math.max(0, quotedYearsFromNow));
  return p.cola ? realAtStart : realAtStart / inflationFactor(a - start);
}

// ---------- the projection
export function project(inp, opt = {}) {
  const extra = opt.extra || 0;
  const cut = opt.ssCut ?? inp.ss.cut;
  const P = planAge(inp);
  const R = Math.max(inp.retireAge, inp.age);
  const n = R - inp.age;
  const N = P - R + 1;
  const realRaise = (1 + inp.raise) / (1 + ECON.inflation) - 1;

  // starting buckets
  const bk = { pretax: 0, roth: 0, taxable: 0 };
  for (const acc of inp.accounts) bk[(ACCOUNT_TYPES[acc.type] || ACCOUNT_TYPES.other).tax] += Number(acc.balance) || 0;

  // equity compensation (after rough tax)
  const eq = inp.equity, eqOn = eq.has && eq.treatment !== 'exclude';
  if (eqOn) {
    bk.taxable += (eq.rsuVested || 0) * (eq.price || 0);                                   // already taxed at vest
    bk.taxable += Math.max(0, (eq.price || 0) - (eq.strike || 0)) * (eq.options || 0) * (1 - TAX.optionTax);
  }

  // accumulation
  const pre = [];   // per year: {age, r, sd, contrib, salary, empContrib, match, limitHit}
  const bal = [{ age: inp.age, total: bk.pretax + bk.roth + bk.taxable, ...bk }];
  let limitHit = false;
  for (let t = 0; t < n; t++) {
    const a = inp.age + t;
    const sal = inp.salary * Math.pow(1 + realRaise, t);
    let emp = inp.contrib.mode === 'pct' ? inp.contrib.pct * sal : (inp.contrib.dollar || 0);
    const lim = LIMITS.k401 + (a >= 60 && a <= 63 ? LIMITS.catchUp6063 : a >= 50 ? LIMITS.catchUp50 : 0);
    if (emp > lim) { emp = lim; limitHit = true; }
    const empPct = sal > 0 ? emp / sal : 0;
    const match = inp.contrib.hasMatch ? (inp.contrib.matchRate || 0) * Math.min(empPct, inp.contrib.matchUpTo || 0) * sal : 0;
    let room401 = lim - emp, x = extra, toPretaxRoth = Math.min(x, room401); x -= toPretaxRoth;
    const iraRoom = LIMITS.ira + (a >= 50 ? LIMITS.iraCatchUp50 : 0); const toIra = Math.min(x, iraRoom); x -= toIra;
    const toTaxable = x;
    const empAll = emp + toPretaxRoth;
    const ty = inp.contrib.type;
    const add = { pretax: match + (ty === 'pretax' ? empAll : ty === 'split' ? empAll / 2 : 0),
                  roth: toIra + (ty === 'roth' ? empAll : ty === 'split' ? empAll / 2 : 0),
                  taxable: toTaxable };
    if (eqOn) {
      if (t < (eq.vestYears || 4)) add.taxable += (eq.rsuUnvested || 0) * (eq.price || 0) * (1 - TAX.rsuTax) / (eq.vestYears || 4);
      if (t >= 1) add.taxable += (eq.grantsPerYear || 0) * (1 - TAX.rsuTax);
    }
    for (const ev of inp.events) if (Math.round(ev.age) === a) add.taxable += Number(ev.amount) || 0;
    const rr = returnAt(inp, a, false);
    for (const k of ['pretax', 'roth', 'taxable']) bk[k] = bk[k] * (1 + rr.geo) + add[k];
    if (bk.taxable < 0) { bk.pretax += bk.taxable; bk.taxable = 0; }
    const c = add.pretax + add.roth + add.taxable;
    pre.push({ age: a, r: rr.geo, sd: rr.sd, contrib: c - extra, salary: sal, emp, match });
    bal.push({ age: a + 1, total: bk.pretax + bk.roth + bk.taxable, ...bk });
  }
  const egg = bk.pretax + bk.roth + bk.taxable;
  const finalSalary = inp.salary * Math.pow(1 + realRaise, Math.max(0, n - 1));
  const shares = egg > 0 ? { pretax: bk.pretax / egg, roth: bk.roth / egg, taxable: bk.taxable / egg } : { pretax: 0, roth: 0, taxable: 1 };

  // retirement years
  const claim = effectiveClaimAge(inp);
  const ssBase = ssAnnualAt(inp, claim);
  const post = [];
  for (let t = 0; t < N; t++) {
    const a = R + t, year = PLAN_YEAR + (a - inp.age);
    const ss = a >= claim ? ssBase * (cut && year >= SS.depletionYear ? SS.cutFactor : 1) : 0;
    const pen = pensionRealAt(inp, a);
    let streams = 0;
    for (const s of inp.streams) {
      const end = s.endAge && s.endAge > 0 ? s.endAge : 999;
      if (a >= s.startAge && a <= end) streams += s.inflation ? s.amount : s.amount / inflationFactor(a - inp.age);
    }
    const shape = inp.spending === 'front' && a >= 75 ? Math.max(0.8, 1 - 0.015 * (a - 74)) : 1;
    const relief = inp.home.hasMortgage && inp.home.payoffAge > R && a >= inp.home.payoffAge ? (inp.home.payment || 0) * 12 / inflationFactor(a - inp.age) : 0;
    let costs = 0;
    if (a < 65) costs += inp.health.pre65 || 0;
    if (inp.health.ltc && a === COSTS.ltcAge) costs += COSTS.ltcReserve;
    let events = 0;
    for (const ev of inp.events) if (Math.round(ev.age) === a) events += Number(ev.amount) || 0;
    const rr = returnAt(inp, a, true);
    const fixed = -relief + costs - ss - pen - streams - events;   // net cash need besides discretionary spending
    post.push({ age: a, year, ss, pen, streams, shape, relief, costs, events, fixed, r: rr.geo, sd: rr.sd });
  }

  // present values (withdrawals at end of each year)
  let disc = 1, pvShape = 0, pvFixed = 0;
  for (const y of post) { disc /= (1 + y.r); y.v = disc; pvShape += y.shape * disc; pvFixed += y.fixed * disc; }
  const legacyPV = (inp.legacy || 0) * disc;
  const k = Math.max(0, (egg - pvFixed - legacyPV) / pvShape);   // sustainable first-year spending (average markets)
  const needEgg = inp.goal * pvShape + pvFixed + legacyPV;

  // FV factor of $1/yr extra saving
  let A = 0; for (let t = 0; t < n; t++) { A = A * (1 + pre[t].r) + 1; }
  const extraNeeded = n > 0 ? Math.max(0, (needEgg - egg) / A) : null;
  const lumpNeeded = Math.max(0, needEgg - egg);

  // year rows for charts (on-track path)
  let b = egg;
  const rows = post.map((y) => {
    const need = k * y.shape - y.relief + y.costs;
    const sources = y.ss + y.pen + y.streams;
    const withdrawal = need - sources - y.events;
    const row = { ...y, start: b, need, goalNeed: inp.goal * y.shape - y.relief + y.costs, savings: Math.max(0, need - sources), withdrawal };
    b = b * (1 + y.r) - withdrawal;
    return row;
  });
  const path = bal.slice(0, -1).map((x) => ({ age: x.age, bal: x.total })).concat(rows.map((r) => ({ age: r.age, bal: Math.max(0, r.start) })));
  path.push({ age: P + 1, bal: Math.max(0, b) });

  const first = rows[0];
  return {
    P, R, n, N, claim, egg, k, firstYear: k, goal: inp.goal, gap: k - inp.goal, coverage: inp.goal > 0 ? k / inp.goal : 1,
    extraNeeded, lumpNeeded, needEgg, A, shares, bucketsAtRetirement: { ...bk },
    first: { savings: first.savings, ss: first.ss, pen: first.pen, streams: first.streams, costs: first.costs, relief: first.relief },
    rows, pre, path, finalSalary, limitHit, ssBase, yearsToRetire: n,
    toFuture: (dollars, age) => dollars * inflationFactor((age ?? R) - inp.age),
  };
}

// ---------- Monte Carlo
function rng(seed) {
  let s = seed | 0;
  const u = () => { s = (s + 0x6D2B79F5) | 0; let x = Math.imul(s ^ (s >>> 15), 1 | s); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return (((x ^ (x >>> 14)) >>> 0) + 0.5) / 4294967296; };
  let spare = null;
  return () => { if (spare !== null) { const z = spare; spare = null; return z; } const r = Math.sqrt(-2 * Math.log(u())), th = 2 * Math.PI * u(); spare = r * Math.sin(th); return r * Math.cos(th); };
}

export function simulate(inp, opt = {}) {
  const pr = opt.proj || project(inp, opt);
  const paths = opt.paths || 2000, extra = opt.extra || 0;
  const g = rng(opt.seed || 4242);
  const legacy = inp.legacy || 0;
  const startTotal = inp.accounts.reduce((s, a) => s + (Number(a.balance) || 0), 0);
  // starting balance must include equity added at t=0
  const b0 = pr.path[0].bal;
  let okGoal = 0, okTrack = 0;
  const depl = [];
  const T = pr.path.length;
  const store = opt.bands ? Array.from({ length: T }, () => new Float64Array(paths)) : null;
  for (let p = 0; p < paths; p++) {
    let b = b0;
    if (store) store[0][p] = b;
    for (let t = 0; t < pr.n; t++) {
      const y = pr.pre[t];
      const R = y.r + y.sd * y.sd / 2 + y.sd * g();
      b = b * (1 + R) + y.contrib + extra;
      if (store) store[t + 1][p] = b;
    }
    let bg = b, bt = b, aliveG = true, aliveT = true, dAge = 999;
    for (let t = 0; t < pr.N; t++) {
      const y = pr.rows[t];
      const R = y.r + y.sd * y.sd / 2 + y.sd * g();
      const wT = pr.k * y.shape + y.fixed;
      const wG = inp.goal * y.shape + y.fixed;
      if (aliveT) { bt = bt * (1 + R) - wT; if (bt < 0) { aliveT = false; dAge = y.age; } }
      if (aliveG) { bg = bg * (1 + R) - wG; if (bg < 0) aliveG = false; }
      if (store) store[pr.n + t + 1][p] = Math.max(0, aliveT ? bt : 0);
    }
    if (aliveT && bt < legacy * 0.999) aliveT = false;
    if (aliveG && bg < legacy * 0.999) aliveG = false;
    okGoal += aliveG; okTrack += aliveT; depl.push(dAge);
  }
  depl.sort((x, y) => x - y);
  const out = { pGoal: okGoal / paths, pOnTrack: okTrack / paths, weakDepletionAge: depl[Math.floor(paths * 0.1)] };
  if (store) {
    const q = (arr, f) => { const s = Array.from(arr).sort((x, y) => x - y); return Math.max(0, s[Math.floor(f * (s.length - 1))]); };
    out.bands = store.map((arr, i) => ({ age: pr.path[i].age, p10: q(arr, 0.1), p50: q(arr, 0.5), p90: q(arr, 0.9) }));
  }
  void startTotal;
  return out;
}

export function extraForProbability(inp, target, opt = {}) {
  const pr = opt.proj || project(inp, opt);
  if (pr.n === 0) return null;
  const paths = opt.paths || 1000;
  const f = (x) => simulate(inp, { ...opt, proj: pr, extra: x, paths, seed: 777 }).pGoal;
  if (f(0) >= target) return 0;
  let lo = 0, hi = Math.max(20000, inp.salary * 0.6);
  if (f(hi) < target) return null;
  for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (f(m) >= target) hi = m; else lo = m; }
  return hi;
}

// ---------- taxes in the first retirement year (today's dollars)
export function bracketTax(x) {
  let tax = 0, prev = 0;
  for (const [top, rate] of TAX.brackets) { if (x <= prev) break; tax += (Math.min(x, top) - prev) * rate; prev = top; }
  return tax;
}
export function stateRate(inp) {
  if (inp.stateTaxRate != null && inp.stateTaxRate !== '') return Number(inp.stateTaxRate);
  if (!inp.state) return 0;
  return TAX.noIncomeTaxStates.includes(inp.state) ? 0 : TAX.defaultStateRate;
}
export function firstYearTaxes(inp, pr) {
  const r0 = pr.rows[0];
  const w = Math.max(0, r0.withdrawal);
  const ordinary = w * pr.shares.pretax + r0.pen + r0.streams;
  const gains = w * pr.shares.taxable * TAX.taxableGainShare;
  const ss = r0.ss;
  const defl = inflationFactor(pr.R - inp.age);
  const t1 = SS.taxThreshold1 / defl, t2 = SS.taxThreshold2 / defl;   // fixed in law, so they shrink in real terms
  const prov = ordinary + gains + 0.5 * ss;
  let taxableSS = 0;
  if (prov > t2) taxableSS = Math.min(0.85 * ss, 0.85 * (prov - t2) + Math.min(0.5 * ss, 0.5 * (t2 - t1)));
  else if (prov > t1) taxableSS = Math.min(0.5 * ss, 0.5 * (prov - t1));
  const deduction = TAX.standardDeduction + (pr.R >= 65 ? TAX.additional65 : 0);
  const ordTaxable = Math.max(0, ordinary + taxableSS - deduction);
  const federal = bracketTax(ordTaxable) + gains * TAX.ltcgRate;
  const state = stateRate(inp) * (ordinary + gains);
  const rothFree = w * pr.shares.roth;
  const income = pr.k;
  return { federal, state, total: federal + state, afterTax: income - federal - state, effective: income > 0 ? (federal + state) / income : 0, rothFree, taxableSS, stateRate: stateRate(inp) };
}

// ---------- Social Security claiming comparison
export function claimComparison(inp) {
  const P = planAge(inp), by = birthYear(inp);
  const pia = ssPiaReal(inp);
  const fra = fraMonths(by) / 12;
  const opts = [62, fra, 70].map((c) => {
    const annual = pia * 12 * claimFactor(c, by);
    const years = Math.max(0, P - Math.ceil(c) + 1);
    return { age: c, monthly: annual / 12, annual, lifetime: annual * years, factor: claimFactor(c, by) };
  });
  const breakeven = (a, b) => { // age where later claim b overtakes a
    if (b.annual <= a.annual) return null;
    return (b.annual * b.age - a.annual * a.age) / (b.annual - a.annual);
  };
  return { options: opts, fra, be62: breakeven(opts[0], opts[1]), be70: breakeven(opts[1], opts[2]) };
}

// ---------- action plan
export function actionPlan(inp, pr, sim, extras) {
  const items = [];
  const sal = inp.salary;
  if (pr.extraNeeded && pr.extraNeeded > 50) {
    const curPct = inp.contrib.mode === 'pct' ? inp.contrib.pct : (inp.contrib.dollar || 0) / sal;
    const newPct = curPct + pr.extraNeeded / sal;
    const takeHome = pr.extraNeeded / 12 * (inp.contrib.type === 'roth' ? 1 : 0.78);
    items.push({ t: `Save about ${usd(pr.extraNeeded / 12)} more a month`, d: `For example, raise your 401(k) from ${pct(curPct)} to ${pct(newPct)} of pay. ${inp.contrib.type === 'roth' ? '' : `Because it’s pre-tax, take-home pay drops by only about ${usd(takeHome)}.`}` });
  } else if (pr.gap >= 0) {
    items.push({ t: 'Keep saving at your current rate', d: 'You’re on track for your goal in average markets. Saving a bit more raises your chance of success.' });
  }
  if (inp.contrib.hasMatch) {
    const curPct = inp.contrib.mode === 'pct' ? inp.contrib.pct : (inp.contrib.dollar || 0) / sal;
    if (curPct < (inp.contrib.matchUpTo || 0)) items.push({ t: `Contribute at least ${pct(inp.contrib.matchUpTo)} to get your full match`, d: 'Anything less leaves free money from your employer on the table.' });
  }
  if (sim && sim.pGoal < 0.75 && extras && extras.e75 != null) items.push({ t: 'Build a cushion for weak markets', d: `Saving about ${usd(Math.round(extras.e75 / 100) * 100)} a year more would give you a 75% chance of reaching your goal.` });
  if (inp.ss.mode !== 'statement') items.push({ t: 'Get your real Social Security estimate', d: 'Takes about 5 minutes at ssa.gov/myaccount. Enter it in Step 3 to replace our estimate.' });
  if ((inp.invest.fee || 0) >= 0.005) items.push({ t: 'Look at your investment fees', d: `You pay about ${(inp.invest.fee * 100).toFixed(1)}% a year. Low-cost index funds often charge under 0.2%. The What-if screen shows what that’s worth.` });
  else items.push({ t: 'Check your investment fees', d: 'Look up the expense ratio of each fund. Keeping total fees under about 0.5% leaves more money compounding for you.' });
  if (inp.age < 50) items.push({ t: 'Mark your calendar for age 50', d: `You can then add up to ${usd(LIMITS.catchUp50)} a year more to your 401(k), and ${usd(LIMITS.catchUp6063)} at ages 60–63 (2026 limits).` });
  if (pr.limitHit) items.push({ t: 'You’re at the 401(k) limit', d: `Put extra savings into an IRA (up to ${usd(LIMITS.ira)} a year) or a brokerage account.` });
  items.push({ t: 'Review the beneficiaries on every account', d: 'Beneficiary forms override your will, so keep them current.' });
  items.push({ t: 'Check back once a year', d: 'Update your balances and see if you’re still on track.' });
  return items;
}

export function usd(x) { return (x < 0 ? '−$' : '$') + Math.round(Math.abs(x)).toLocaleString('en-US'); }
export function pct(x, d = 1) { const v = x * 100; return (Math.abs(v - Math.round(v)) < 0.05 ? Math.round(v) : v.toFixed(d)) + '%'; }
