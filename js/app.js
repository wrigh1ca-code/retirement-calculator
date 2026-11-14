import * as E from './engine.js';
import { STATES, MIXES, LIMITS, COSTS, PLAN_YEAR, ECON, lifeExpectancyAge } from './assumptions.js';

const SITE_NAME = 'Retirement Planner';
const STORE_KEY = 'rp.plan.v1';
const app = document.getElementById('app');
const { usd, pct } = E;

// ---------------------------------------------------------------- state
let S = load() || E.defaultInputs();
const ui = { dollars: 'today', wi: null, cache: {} };

function load() {
  try { const raw = localStorage.getItem(STORE_KEY); if (!raw) return null; return merge(E.defaultInputs(), JSON.parse(raw)); } catch { return null; }
}
function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch { /* private mode etc. */ } }
function merge(base, over) {
  if (Array.isArray(base)) return Array.isArray(over) ? over : base;
  if (base && typeof base === 'object') {
    const out = { ...base };
    for (const k of Object.keys(over || {})) out[k] = k in base ? merge(base[k], over[k]) : over[k];
    return out;
  }
  return over === undefined ? base : over;
}
const clone = (x) => JSON.parse(JSON.stringify(x));
function getPath(o, p) { return p.split('.').reduce((a, k) => (a == null ? a : a[k]), o); }
function setPath(o, p, v) { const ks = p.split('.'); const last = ks.pop(); const t = ks.reduce((a, k) => a[k], o); t[last] = v; }
let idn = Date.now();
const newId = () => 'i' + (idn++).toString(36);

// ---------------------------------------------------------------- formatting
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r100 = (x) => Math.round(x / 100) * 100;
const money = (x) => usd(r100(x));
const monthly = (x) => usd(Math.round(x / 12));
function short(x) {
  const a = Math.abs(x), s = x < 0 ? '−$' : '$';
  if (a >= 1e6) return s + (a / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace(/\.?0+$/, '') + 'M';
  if (a >= 1e3) return s + Math.round(a / 1e3) + 'k';
  return s + Math.round(a);
}
const big = (x) => (Math.abs(x) >= 1e6 ? short(x) : money(x));
const pctInt = (p) => Math.round(p * 100) + '%';
const retireYear = () => PLAN_YEAR + Math.max(0, S.retireAge - S.age);
const fut = (x, age = S.retireAge) => x * E.inflationFactor(Math.max(0, age - S.age));

// ---------------------------------------------------------------- input builders
function moneyIn(f, label, opt = {}) {
  const v = getPath(S, f);
  return `${label ? `<label class="lbl" for="${f}">${label}</label>` : ''}<input class="inp ${opt.cls || ''}" id="${f}" type="text" inputmode="decimal" data-f="${f}" data-t="money" value="${v ? usd(v) : opt.blank ? '' : '$0'}" ${opt.aria ? `aria-label="${esc(opt.aria)}"` : ''} ${opt.ph ? `placeholder="${esc(opt.ph)}"` : ''} ${opt.re ? 'data-re="1"' : ''}>`;
}
function pctIn(f, label, opt = {}) {
  const v = getPath(S, f);
  return `${label ? `<label class="lbl" for="${f}">${label}</label>` : ''}<input class="inp ${opt.cls || ''}" id="${f}" type="text" inputmode="decimal" data-f="${f}" data-t="pct" value="${+(v * 100).toFixed(2)}%" ${opt.aria ? `aria-label="${esc(opt.aria)}"` : ''} ${opt.re ? 'data-re="1"' : ''}>`;
}
function intIn(f, label, opt = {}) {
  const v = getPath(S, f);
  return `${label ? `<label class="lbl" for="${f}">${label}</label>` : ''}<input class="inp ${opt.cls || ''}" id="${f}" type="text" inputmode="numeric" data-f="${f}" data-t="int" value="${v ?? ''}" ${opt.aria ? `aria-label="${esc(opt.aria)}"` : ''} ${opt.ph ? `placeholder="${esc(opt.ph)}"` : ''} ${opt.re ? 'data-re="1"' : ''}>`;
}
function chip(f, val, label, extra = '') {
  const on = JSON.stringify(getPath(S, f)) === JSON.stringify(val);
  return `<button type="button" class="chip" data-set="${f}" data-val='${esc(JSON.stringify(val))}' aria-pressed="${on}" ${extra}>${label}</button>`;
}
function opt(f, val, title, sub, extra = '') {
  const on = JSON.stringify(getPath(S, f)) === JSON.stringify(val);
  return `<button type="button" class="opt" data-set="${f}" data-val='${esc(JSON.stringify(val))}' aria-pressed="${on}">${extra}<strong>${title}</strong>${sub ? `<small>${sub}</small>` : ''}</button>`;
}
const help = (q, a) => `<details class="help"><summary>${q}</summary><p>${a}</p></details>`;
const xIcon = `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M4 4 L14 14 M14 4 L4 14" stroke="#4E5F58" stroke-width="2" stroke-linecap="round"/></svg>`;
const logo = `<svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true"><circle cx="15" cy="15" r="14" fill="#1F5F4A"/><path d="M8 19 L13 13 L17 16 L22 9" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

function parseVal(el) {
  const t = el.dataset.t, raw = el.type === 'checkbox' ? el.checked : el.value;
  if (t === 'money') { const neg = /^\s*[-−]/.test(raw); const n = Number(String(raw).replace(/[^0-9.]/g, '')) || 0; return neg ? -n : n; }
  if (t === 'pct') return (Number(String(raw).replace(/[^0-9.]/g, '')) || 0) / 100;
  if (t === 'int') return Math.round(Number(String(raw).replace(/[^0-9.]/g, '')) || 0);
  if (t === 'num') return Number(raw) || 0;
  if (t === 'bool') return !!raw;
  return raw;
}

// ---------------------------------------------------------------- routing
const ROUTES = ['about', 'savings', 'income', 'plan', 'whatif'];
const STEP_NAMES = { about: 'About you', savings: 'Savings', income: 'Income sources', plan: 'Your plan' };
const route = () => { const r = (location.hash.replace(/^#\/?/, '') || 'about'); return ROUTES.includes(r) ? r : 'about'; };
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });

function header(r) {
  const order = ['about', 'savings', 'income', 'plan'];
  const ci = order.indexOf(r === 'whatif' ? 'plan' : r);
  const items = order.map((k, i) => `<li class="${i < ci ? 'done' : i === ci ? 'cur' : ''}"><a href="#/${k}" ${i === ci ? 'aria-current="step"' : ''}><span class="num">${i < ci ? '✓' : i + 1}</span>${STEP_NAMES[k]}</a></li>`).join('');
  const stepNo = Math.min(ci + 1, 3);
  return `<header class="topbar"><div class="in">
    <a class="brand" href="#/about">${logo}<span>${SITE_NAME}</span></a>
    <nav aria-label="Progress"><ol class="steps">${items}</ol></nav>
    ${ci < 3 ? `<div class="mprogress"><strong style="color:var(--green)">Step ${stepNo} of 3</strong> · ${STEP_NAMES[order[ci]]}<div class="track"><div style="width:${stepNo * 33.3}%"></div></div></div>` : ''}
  </div></header>`;
}
function footer() {
  return `<footer class="foot">
    <p><strong style="color:var(--ink-2)">Educational estimates, not financial, tax or legal advice.</strong> Results will differ from reality. Markets, tax law and Social Security rules change. Consider a fee-only financial planner before big decisions.</p>
    <p>Private by design: your answers stay in this browser. We never ask for account logins or your Social Security number.</p>
    <div class="row noprint">
      <button class="link" data-act="download">Download my plan</button>
      <label class="link" style="display:inline-flex;align-items:center">Open a saved plan<input type="file" accept="application/json" data-act="upload" class="sr-only"></label>
      <button class="link" data-act="print">Print / save as PDF</button>
      <button class="link" data-act="reset">Start over</button>
    </div>
  </footer>`;
}

function render() {
  const r = route();
  if (r !== 'whatif') ui.wi = null;
  let body = '';
  if (r === 'about') body = viewAbout();
  if (r === 'savings') body = viewSavings();
  if (r === 'income') body = viewIncome();
  if (r === 'plan') body = viewPlan();
  if (r === 'whatif') body = viewWhatIf();
  const focusId = document.activeElement && document.activeElement.id;
  app.innerHTML = header(r) + body + footer();
  if (focusId) { const n = document.getElementById(focusId); if (n) n.focus({ preventScroll: true }); }
  document.title = `${r === 'plan' ? 'Your plan' : r === 'whatif' ? 'What if…' : STEP_NAMES[r]} · ${SITE_NAME}`;
  if (['about', 'savings', 'income'].includes(r)) updateLive();
  if (r === 'whatif') updateWhatIf();
}

// ---------------------------------------------------------------- shared pieces
function exampleBanner() {
  if (!S._example) return '';
  return `<div class="banner noprint"><span>We’ve filled in an <strong>example person</strong> so you can see how it works. Replace the numbers with your own.</span>
    <span class="row" style="gap:8px"><button class="chip" data-act="clearExample">Clear example values</button><button class="chip" data-act="dismissExample">Got it</button></span></div>`;
}
function side() {
  return `<aside class="side" aria-live="polite"><div class="live" id="live"></div>
    <div class="card" style="font-size:14px;color:var(--ink-2);gap:6px"><strong style="color:var(--ink)">Private by design.</strong> No account logins, no SSN. Your answers are saved only in this browser.</div></aside>`;
}
function mbar(next, label) {
  return `<div class="mbar noprint"><div class="stats" id="mstats"></div><a class="btn" href="#/${next}">${label}</a></div>`;
}
function navRow(prev, next, label) {
  return `<div class="nav">${prev ? `<a href="#/${prev}" style="display:inline-flex;align-items:center;min-height:48px;font-weight:600">← Back</a>` : '<span></span>'}<a class="btn primary" href="#/${next}">${label}</a></div>`;
}

let liveTimer = null;
function scheduleLive() { clearTimeout(liveTimer); liveTimer = setTimeout(updateLive, 120); }
function updateLive() {
  const el = document.getElementById('live');
  let pr; try { pr = E.project(S); } catch (e) { console.error(e); return; }
  const P = pr.P;
  const cov = Math.max(0, Math.min(1, pr.coverage));
  if (el) {
    el.innerHTML = `<div class="t">Your forecast so far</div>
      <div class="l">Retirement starts in</div><div class="v">${pr.n} year${pr.n === 1 ? '' : 's'}</div>
      <div class="l">Money needs to last until</div><div class="v">age ${P}</div>
      <div class="l">On track for, first year</div><div class="v">${money(pr.k)}<span style="font-size:16px;font-weight:500"> /yr</span></div>
      <div class="l">Nest egg at ${pr.R}</div><div class="v">${big(pr.egg)}</div>
      <div style="margin-top:16px"><div style="display:flex;justify-content:space-between;font-size:13px;color:#C9DCD3"><span>Toward your ${money(S.goal)} goal</span><span>${pctInt(pr.coverage)}</span></div>
      <div class="meter"><div style="width:${cov * 100}%"></div></div></div>
      <p style="margin-top:14px;font-size:13px;color:#C9DCD3">Updates as you type. Today’s dollars.</p>`;
  }
  const ms = document.getElementById('mstats');
  if (ms) ms.innerHTML = `<span>On track <strong>${short(pr.k)}</strong></span><span>Goal <strong>${short(S.goal)}</strong></span><span><strong>${pctInt(pr.coverage)}</strong> of goal</span>`;
  // keep chip states in sync without re-rendering
  document.querySelectorAll('[data-set]').forEach((b) => b.setAttribute('aria-pressed', String(JSON.stringify(getPath(S, b.dataset.set)) === b.dataset.val)));
  // small inline computed values
  const L = liveValues(pr);
  document.querySelectorAll('[data-live]').forEach((n) => { const k = n.dataset.live; if (k in L) n.innerHTML = L[k]; });
}
function liveValues(pr) {
  const le = lifeExpectancyAge(S.age, S.sex);
  const sal = S.salary;
  const emp = S.contrib.mode === 'pct' ? S.contrib.pct * sal : S.contrib.dollar;
  const empPct = sal ? emp / sal : 0;
  const match = S.contrib.hasMatch ? S.contrib.matchRate * Math.min(empPct, S.contrib.matchUpTo) * sal : 0;
  const total = S.accounts.reduce((s, a) => s + (Number(a.balance) || 0), 0);
  const pia = E.ssPiaReal(S);
  const claim = E.effectiveClaimAge(S);
  const penStart = S.pension.startAge || S.retireAge;
  const penReal = E.pensionRealAt(S, penStart);
  const penNom = penReal * E.inflationFactor(penStart - S.age);
  const ret = E.returnAt(S, S.age, false);
  return {
    le: `age ${le}`, cush5: `+5 yrs (${le + 5})`, cush8: `+8 yrs (${le + 8})`, cush10: `+10 yrs (${le + 10})`,
    sexAge: `${S.age}-year-old ${S.sex === 'male' ? 'man' : S.sex === 'female' ? 'woman' : 'person'}`, plan: `age ${pr.P}`, planYears: `${pr.N} years`,
    goal80: money(0.8 * pr.finalSalary), goalMonthly: money(S.goal / 12),
    goalFuture: money(fut(S.goal)), retYear: String(retireYear()),
    contribEq: `= ${money(emp)} a year${S.contrib.mode === 'dollar' ? ` (${pct(empPct)} of pay)` : ''}`,
    matchEq: S.contrib.hasMatch ? `= <strong style="color:var(--ink)">${pct(Math.min(empPct, S.contrib.matchUpTo) * S.contrib.matchRate)} of pay, ${money(match)} a year</strong>` : 'No employer match.',
    total: usd(total),
    ssEst: `${usd(Math.round(pia * E.claimFactor(claim, E.birthYear(S))))} /mo`, ssClaim: String(claim),
    ssPia: usd(Math.round(pia)),
    penEst: `${usd(Math.round(penNom))} /yr`, penFormula: S.pension.kind === 'formula' ? `${pct(S.pension.multiplier, 2)} × ${usd(S.pension.avgPay)} × ${S.pension.years}${S.pension.stillWorking ? '+' : ''} years` : 'Your stated amount',
    penReal: money(penReal),
    retEst: pct(ret.nominal, 1),
  };
}

// ---------------------------------------------------------------- Step 1
function viewAbout() {
  const le = lifeExpectancyAge(S.age, S.sex);
  const retireChips = [62, 65, 67, 70].map((a) => chip('retireAge', a, String(a), 'data-re="1"')).join('');
  return `<main class="page" id="main">${exampleBanner()}<div class="split" style="margin-top:${S._example ? 16 : 0}px"><section class="main">
    <div><p class="eyebrow">Step 1 of 3 · about 1 minute</p><h1>Let’s start with you</h1><p class="lede">A few basics shape everything else. We’ve filled in sensible defaults. Change anything that doesn’t fit.</p></div>

    <div class="card">
      <span class="lbl" style="margin:0">Who are we planning for?</span>
      <div class="chips">${chip('household', 'single', 'Just me')}${chip('household', 'couple', 'Me + spouse or partner')}</div>
      ${S.household === 'couple' ? `<div class="box"><p class="hint" style="margin:0"><strong style="color:var(--ink)">Couples planning is coming next.</strong> For now, enter combined savings and income, and add your partner’s Social Security or pension as “Other income” in Step 3.</p></div>` : ''}
      <div style="max-width:360px"><label class="lbl" for="state">State you plan to retire in</label>
        <select class="inp" id="state" data-f="state" data-re="1"><option value="">Choose a state</option>${STATES.map(([c, n]) => `<option value="${c}" ${S.state === c ? 'selected' : ''}>${n}</option>`).join('')}</select>
        <p class="hint">Used to estimate state income tax.</p></div>
    </div>

    <div class="card"><div class="grid">
      <div>${intIn('age', 'Your age today', { re: true })}</div>
      <div><label class="lbl" for="sex">Sex at birth <span style="font-weight:400;color:var(--ink-3)">(optional)</span></label>
        <select class="inp" id="sex" data-f="sex" data-re="1"><option value="female" ${S.sex === 'female' ? 'selected' : ''}>Female</option><option value="male" ${S.sex === 'male' ? 'selected' : ''}>Male</option><option value="" ${!S.sex ? 'selected' : ''}>Prefer not to say</option></select>
        <p class="hint">Only used to look up life-expectancy tables.</p></div>
      <div class="full"><span class="lbl">When do you want to retire?</span>
        <div class="row">${retireChips}<span style="display:inline-flex;align-items:center;gap:8px">or age ${intIn('retireAge', '', { cls: 'w-sm', aria: 'Retirement age', re: true })}</span></div>
        <p class="hint">67 is Social Security’s full retirement age for anyone born in 1960 or later. Retiring before 65? We’ll add health-insurance costs until Medicare starts.</p></div>
    </div></div>

    <div class="card">
      <div class="row between"><h2>How long should your money last?</h2></div>
      <div class="callout" style="align-items:flex-start">
        <div style="flex:1 1 240px"><p style="font-size:14px;color:var(--ink-2)">SSA life tables say a <span data-live="sexAge"></span> lives to about</p><p class="v" style="margin-top:4px" data-live="le">age ${le}</p></div>
        <div style="flex:1 1 300px"><p style="font-size:14px;font-weight:600;margin-bottom:8px">About half of people outlive the average, so add a cushion:</p>
          <div class="chips">${[5, 8, 10].map((c) => chip('cushion', c, `<span data-live="cush${c}">+${c} yrs (${le + c})</span>`)).join('')}</div></div>
      </div>
      ${help('Why add extra years?', '“Life expectancy” is an average, so about half of people live longer. Running out of money at 85 is a much bigger problem than having some left over, so planners add a cushion. If your parents or grandparents lived into their 90s, pick +10.')}
      <p class="hint" style="margin:0">We’ll plan for your money to last until <strong style="color:var(--ink)" data-live="plan"></strong>.</p>
    </div>

    <div class="card"><div class="grid">
      <div>${moneyIn('salary', 'Annual income before taxes')}</div>
      <div>${pctIn('raise', 'Expected yearly raise')}<p class="hint">Suggested: about 2.4% inflation plus ~1% real wage growth, in line with the Social Security Trustees’ long-run assumptions.</p>
        ${help('Why does this matter?', 'Your future pay drives how much you save and the size of your Social Security check. If you expect big promotions, go higher. If your pay is mostly flat, try 2.5%, which roughly keeps up with prices.')}</div>
      <div class="full card tint" style="padding:20px">
        <label class="lbl" for="goal" style="font-size:17px;margin:0">How much income would you need to live comfortably in your first year of retirement?</label>
        <p class="hint" style="margin:0">Before taxes, in today’s dollars: what you’d need if you retired tomorrow. We’ll grow it with inflation.</p>
        <div class="row">${moneyIn('goal', '', { cls: 'big', aria: 'Comfortable first-year income' })}<span style="color:var(--ink-2)">a year · about <span data-live="goalMonthly"></span> a month</span></div>
        <div class="row" style="gap:8px"><span style="font-size:14px;color:var(--ink-2)">Not sure?</span><button class="chip" data-act="use80">Use 80% of my final pay (<span data-live="goal80"></span>)</button></div>
        ${help('Why today’s dollars?', `It’s easier to picture what you’d need now than in ${retireYear()}. We grow your goal with inflation (about <span data-live="goalFuture"></span> by <span data-live="retYear"></span>) so the comparison is fair. Many people need 70–85% of their pre-retirement pay, because payroll taxes and retirement saving stop.`)}
      </div>
      <div class="full"><span class="lbl">How do you expect spending to change?</span>
        <div class="chips">${chip('spending', 'steady', 'Steady, rising with prices', 'data-re="1"')}${chip('spending', 'front', 'More in early years, less later', 'data-re="1"')}</div>
        <p class="hint">Many retirees travel and spend more in their 60s, then spend less in their late 70s and 80s. “Less later” trims spending 1.5% a year from 75, to no lower than 80%.</p></div>
    </div></div>

    ${navRow(null, 'savings', 'Continue to savings →')}
  </section>${side()}</div>${mbar('savings', 'Continue to savings →')}</main>`;
}

// ---------------------------------------------------------------- Step 2
function viewSavings() {
  const accs = S.accounts.map((a, i) => {
    const t = E.ACCOUNT_TYPES[a.type] || E.ACCOUNT_TYPES.other;
    const taxWord = { pretax: 'pre-tax', roth: 'tax-free', taxable: 'taxable' }[t.tax];
    return `<div class="item"><span class="name">${t.label} <small>· ${taxWord}</small></span>
      <div style="width:200px">${moneyIn(`accounts.${i}.balance`, '', { aria: `${t.label} balance` })}</div>
      <button type="button" class="x" data-act="rmAccount" data-i="${i}" aria-label="Remove ${t.label}">${xIcon}</button></div>`;
  }).join('');
  const addChips = Object.entries(E.ACCOUNT_TYPES).map(([k, v]) => `<button class="chip ghost" data-act="addAccount" data-type="${k}">+ ${v.label}</button>`).join('');
  const inv = S.invest;
  const mixOpts = Object.entries(MIXES).map(([k, m]) => {
    const r = E.returnAt({ ...S, invest: { ...inv, mode: 'preset', preset: k } }, S.age, false).nominal + inv.fee;
    const on = inv.mode === 'preset' && inv.preset === k;
    return `<button type="button" class="opt" data-act="mix" data-mix="${k}" aria-pressed="${on}"><strong>${m.label}</strong><small>${m.stocks}% stocks · ${m.bonds}% bonds</small><span class="big">~${pct(r, 1)}</span></button>`;
  }).join('');
  const eq = S.equity;
  return `<main class="page" id="main"><div class="split"><section class="main">
    <div><p class="eyebrow">Step 2 of 3 · about 2 minutes</p><h1>What you’ve saved so far</h1><p class="lede">Rough balances are fine. Your latest statement is close enough. Tap an account type to add it.</p></div>

    <div class="card"><h2>Retirement and savings accounts</h2>
      <div class="stack" style="gap:12px">${accs || '<p class="hint">No accounts yet. Add one below.</p>'}</div>
      <div class="chips">${addChips}</div>
      <div class="row between" style="border-top:1px solid var(--line);padding-top:14px;font-weight:600"><span>Total saved</span><span data-live="total"></span></div>
    </div>

    <div class="card">
      <div class="row between"><div><h2>Stock from your employer</h2><p class="hint" style="margin-top:4px">Restricted stock (RSUs), stock options or ESPP shares.</p></div>
        <div class="chips">${chip('equity.has', true, 'I have some')}${chip('equity.has', false, 'None')}</div></div>
      ${eq.has ? `
      <div class="box" style="background:#fff;border:1px solid var(--line)"><strong>RSUs / restricted stock and ESPP shares</strong>
        <div class="grid sm"><div>${intIn('equity.rsuVested', 'Vested shares you still hold')}</div><div>${intIn('equity.rsuUnvested', 'Unvested shares')}</div><div>${moneyIn('equity.price', 'Share price today')}</div></div>
        <div class="grid sm"><div><label class="lbl" for="vy">Unvested shares vest over</label><select class="inp" id="vy" data-f="equity.vestYears" data-t="int">${[1, 2, 3, 4, 5].map((y) => `<option value="${y}" ${eq.vestYears === y ? 'selected' : ''}>${y} year${y > 1 ? 's' : ''}, evenly</option>`).join('')}</select></div>
          <div>${moneyIn('equity.grantsPerYear', 'New grants each year (value)', { ph: '$0' })}</div></div>
        ${help('What are vesting and strike price?', '<strong>Vesting</strong> is when shares become yours to keep. Unvested shares usually disappear if you leave the company. The <strong>strike price</strong> is what you pay per share to use an option. Options are only worth something when the share price is above the strike price.')}
      </div>
      <div class="box" style="background:#fff;border:1px solid var(--line)"><strong>Stock options</strong>
        <div class="grid sm"><div>${intIn('equity.options', 'Number of options')}</div><div>${moneyIn('equity.strike', 'Strike (exercise) price')}</div>
          <div><label class="lbl" for="ot">Type</label><select class="inp" id="ot" data-f="equity.optionType"><option value="unknown">Not sure</option><option value="iso" ${eq.optionType === 'iso' ? 'selected' : ''}>ISO</option><option value="nso" ${eq.optionType === 'nso' ? 'selected' : ''}>NSO / NQSO</option></select></div></div>
        <p class="hint" style="margin:0">We count (share price − strike) × options, less about 35% tax. Options below the strike count as $0.</p></div>
      <div class="box"><span class="lbl" style="margin:0">How should we count it?</span>
        <div class="chips">${chip('equity.treatment', 'sell', 'Sell as it vests, add to savings')}${chip('equity.treatment', 'hold', 'Hold it as company stock')}${chip('equity.treatment', 'exclude', 'Leave it out')}</div>
        <p class="hint" style="margin:0">We assume about 30% tax at vesting. Holding a lot of one company’s stock is risky: your paycheck and savings would depend on the same company.</p></div>` : ''}
    </div>

    <div class="card"><h2>What goes in each year</h2>
      <div class="chips">${chip('contrib.mode', 'pct', '% of my pay')}${chip('contrib.mode', 'dollar', 'Dollar amount')}</div>
      <div class="grid">
        <div>${S.contrib.mode === 'pct' ? pctIn('contrib.pct', 'You contribute') : moneyIn('contrib.dollar', 'You contribute (per year)')}
          <p class="hint"><span data-live="contribEq"></span>. 2026 limit: ${usd(LIMITS.k401)}, plus ${usd(LIMITS.catchUp50)} catch-up from age 50 (${usd(LIMITS.catchUp6063)} at 60–63).</p></div>
        <div><span class="lbl">Your contributions go in as</span>
          <div class="chips">${chip('contrib.type', 'pretax', 'Pre-tax')}${chip('contrib.type', 'roth', 'Roth')}${chip('contrib.type', 'split', 'Split')}</div>
          ${help('Pre-tax or Roth?', 'Pre-tax: you skip income tax now and pay it when you withdraw. Roth: you pay tax now and withdrawals in retirement are tax-free. If you expect a lower tax rate in retirement, pre-tax usually wins. Not sure? A split hedges your bets.')}</div>
      </div>
      <div class="box"><div class="row between"><span class="lbl" style="margin:0">Your employer’s match</span><div class="chips">${chip('contrib.hasMatch', true, 'I get a match')}${chip('contrib.hasMatch', false, 'No match')}</div></div>
        ${S.contrib.hasMatch ? `<div class="row" style="font-size:16px"><span>Matches</span>${pctIn('contrib.matchRate', '', { cls: 'w-sm', aria: 'Match rate' })}<span>of the first</span>${pctIn('contrib.matchUpTo', '', { cls: 'w-sm', aria: 'Match limit' })}<span>of pay you put in</span></div>` : ''}
        <p class="hint" style="margin:0" data-live="matchEq"></p>
        ${help('How does a match work?', 'Your employer adds money when you save. With “50% of the first 6%,” every dollar you put in, up to 6% of your pay, earns 50 cents from your employer. Saving less than that leaves free money on the table.')}</div>
    </div>

    <div class="card"><div class="row between"><h2>How is your money invested?</h2>
      <div class="chips">${chip('invest.mode', 'preset', 'Pick a mix')}${chip('invest.mode', 'custom', 'Enter exact %')}${chip('invest.mode', 'targetDate', 'Target-date fund')}</div></div>
      ${inv.mode === 'preset' ? `<p class="hint" style="margin:0">Pick the mix closest to yours. Yearly returns before inflation, after your fees.</p><div class="grid sm">${mixOpts}</div>` : ''}
      ${inv.mode === 'custom' ? `<div class="grid sm"><div>${intIn('invest.stocks', 'Stocks %')}</div><div>${intIn('invest.bonds', 'Bonds %')}</div><div>${intIn('invest.cash', 'Cash %')}</div></div><p class="hint" style="margin:0">Expected return: <strong style="color:var(--ink)" data-live="retEst"></strong> a year after fees.</p>` : ''}
      ${inv.mode === 'targetDate' ? `<p class="hint" style="margin:0">We follow a typical glide path: about ${Math.min(90, Math.max(30, 120 - S.age))}% stocks now, getting more conservative each year. Expected return now: <strong style="color:var(--ink)" data-live="retEst"></strong>.</p>` : ''}
      <div><span class="lbl">Once you retire</span><div class="chips">${chip('invest.retirement', 'conservative', 'Shift to 40% stocks')}${chip('invest.retirement', 'same', 'Keep the same mix')}${inv.mode === 'targetDate' ? chip('invest.retirement', 'targetDate', 'Keep following the fund') : ''}</div></div>
      <div class="row" style="align-items:flex-end"><div style="flex:0 1 200px">${pctIn('invest.fee', 'Yearly fees', { re: true })}</div>
        <p class="hint" style="margin:0;flex:1 1 280px">Fund expense ratios plus any advisor fee. Index funds often charge under 0.2%; advisors often about 1%.</p></div>
      ${help('Where do these returns come from?', 'Since 1926, US stocks have returned roughly 10% a year and bonds roughly 5% before inflation. Stock prices are high relative to company earnings today, so many forecasters expect less ahead. We assume about 7.8% for stocks, 4.5% for bonds and 3% for cash. Returns are averages: some years will be much worse, which is why your plan also shows a chance of success.')}
    </div>

    ${navRow('about', 'income', 'Continue to income sources →')}
  </section>${side()}</div>${mbar('income', 'Continue →')}</main>`;
}

// ---------------------------------------------------------------- Step 3
function viewIncome() {
  const by = E.birthYear(S), fra = E.fraMonths(by) / 12;
  const minClaim = Math.max(62, Math.min(S.retireAge, 70));
  const claimChips = [...new Set([62, 65, Math.round(fra), 68, 70, minClaim])].filter((a) => a >= minClaim).sort((x, y) => x - y)
    .map((a) => chip('ss.claimAge', a, String(a))).join('');
  const p = S.pension;
  const streams = S.streams.map((s, i) => {
    const t = E.STREAM_TYPES[s.type] || E.STREAM_TYPES.other;
    return `<div class="item"><span class="name" style="flex-basis:100%">${t.label}</span>
      <div style="flex:1 1 150px">${moneyIn(`streams.${i}.amount`, 'Per year (today’s $)')}</div>
      <div style="flex:0 1 110px">${intIn(`streams.${i}.startAge`, 'From age')}</div>
      <div style="flex:0 1 110px">${intIn(`streams.${i}.endAge`, 'Until age', { ph: 'Life' })}</div>
      <label style="display:flex;gap:8px;align-items:center;min-height:48px"><input type="checkbox" data-f="streams.${i}.inflation" data-t="bool" ${s.inflation ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--green)">Rises with inflation</label>
      <button type="button" class="x" data-act="rmStream" data-i="${i}" aria-label="Remove ${t.label}">${xIcon}</button></div>`;
  }).join('');
  const events = S.events.map((ev, i) => `<div class="item"><div style="flex:1 1 200px"><label class="lbl" for="ev${i}">What</label><input class="inp" id="ev${i}" data-f="events.${i}.label" value="${esc(ev.label)}"></div>
      <div style="flex:0 1 110px">${intIn(`events.${i}.age`, 'At age')}</div>
      <div style="flex:1 1 160px">${moneyIn(`events.${i}.amount`, 'Amount (− for money out)')}</div>
      <button type="button" class="x" data-act="rmEvent" data-i="${i}" aria-label="Remove event">${xIcon}</button></div>`).join('');
  return `<main class="page" id="main"><div class="split"><section class="main">
    <div><p class="eyebrow">Step 3 of 3 · about 2 minutes</p><h1>Other money coming in</h1><p class="lede">Social Security, pensions and side income all reduce what your savings have to cover.</p></div>

    <div class="card"><h2>Social Security</h2>
      <div class="grid sm">${opt('ss.mode', 'estimate', 'Estimate it for me', 'From your income, using SSA’s benefit formula')}${opt('ss.mode', 'statement', 'I have my SSA statement', 'Enter the monthly amount at full retirement age')}</div>
      <div class="grid">
        ${S.ss.mode === 'estimate' ? `<div>${intIn('ss.yearsWorked', 'Years you’ve worked so far')}<p class="hint">Rough is fine. SSA averages your top 35 years.</p></div>` : `<div>${moneyIn('ss.statementMonthly', `Monthly benefit at ${fra % 1 ? fra.toFixed(1) : fra} on your statement`)}<p class="hint">Use the “full retirement age” amount.</p></div>`}
        <div><span class="lbl">Claim benefits at</span><div class="chips">${claimChips}</div><p class="hint">Your full retirement age is ${Math.floor(fra)}${fra % 1 ? ` and ${Math.round((fra % 1) * 12)} months` : ''}.</p></div>
      </div>
      <div class="callout"><span style="font-size:14px">Estimated benefit at <span data-live="ssClaim"></span> <span style="color:var(--ink-2)">(today’s dollars)</span></span><span class="v" data-live="ssEst"></span></div>
      <div class="box" style="background:var(--amber-tint);border:1px solid var(--amber-line)"><span class="lbl" style="margin:0">Plan for a possible Social Security cut?</span>
        <div class="chips">${chip('ss.cut', false, 'Full benefits')}${chip('ss.cut', true, 'Cut to 80% from 2034')}</div>
        <p class="hint" style="margin:0;color:#6B4A16">Unless Congress acts, Social Security’s trust funds are projected to run short in the early 2030s. After that, incoming taxes would cover about 80% of promised benefits.</p></div>
      ${help('When should I claim?', 'You can start at 62, but your check is permanently about 30% smaller than at 67. Each year you wait past full retirement age, up to 70, adds 8%. Waiting usually pays off if you live past your late 70s. Your plan compares all three.')}
      ${help('How do you estimate it?', 'We estimate your top 35 years of earnings, apply SSA’s 2026 benefit formula, and show the result at today’s wage levels, the same way your SSA statement does. Get your real number at ssa.gov/myaccount.')}
    </div>

    <div class="card"><div class="row between"><h2>Pension</h2><div class="chips">${chip('pension.has', true, 'I have one')}${chip('pension.has', false, 'No pension')}</div></div>
      ${p.has ? `
      <div class="box"><p style="font-size:14px;font-weight:600">Most pensions work like this:</p><p style="font-family:var(--display);font-size:18px">multiplier × average of highest-paid years × years of service</p>
        <div class="chips">${chip('pension.kind', 'formula', 'Yes, that’s mine')}${chip('pension.kind', 'amount', 'Mine is different. I’ll enter the amount')}</div></div>
      ${p.kind === 'formula' ? `<div class="grid sm">
        <div>${pctIn('pension.multiplier', 'Multiplier')}<p class="hint">Often 1–2.5%. It’s in your plan summary.</p>${help('What’s a multiplier?', 'The share of your pay you earn for each year worked. At 1.5%, 20 years of service earns 30% of your average pay, every year, for life.')}</div>
        <div>${intIn('pension.years', 'Years of service so far')}</div>
        <div>${moneyIn('pension.avgPay', p.stillWorking ? 'Highest-years average pay so far' : 'Highest-years average pay')}<p class="hint">${p.stillWorking ? 'We’ll project it forward with your raises.' : 'Usually your best 3 or 5 years.'}</p></div></div>
        <div class="grid"><div><span class="lbl">Still working for this employer?</span><div class="chips">${chip('pension.stillWorking', true, 'Yes')}${chip('pension.stillWorking', false, 'No, it’s frozen')}</div></div>` :
      `<div class="grid"><div>${moneyIn('pension.monthly', 'Monthly amount at the start age')}<p class="hint">As shown on your pension statement.</p></div>`}
        <div>${intIn('pension.startAge', 'Pension starts at age')}</div>
        <div><span class="lbl">Rises with inflation (COLA)?</span><div class="chips">${chip('pension.cola', true, 'Yes')}${chip('pension.cola', false, 'No')}</div>
          ${help('What’s a COLA?', 'A cost-of-living adjustment raises your pension each year to keep up with prices. Without one, a fixed check buys about 20% less after 10 years of normal inflation. Most government pensions have one; most company pensions don’t.')}</div></div>
      <div class="callout"><span style="font-size:14px" data-live="penFormula"></span><span class="v" data-live="penEst"></span></div>` : ''}
    </div>

    <div class="card"><h2>Anything else?</h2>
      <div class="stack" style="gap:12px">${streams}</div>
      <div class="chips">${Object.entries(E.STREAM_TYPES).map(([k, v]) => `<button class="chip ghost" data-act="addStream" data-type="${k}">+ ${v.label}</button>`).join('')}</div>
    </div>

    <div class="card"><h2>Big one-time events</h2><p class="hint" style="margin:0">Money in or out at a specific age. Skip this if nothing comes to mind.</p>
      <div class="stack" style="gap:12px">${events}</div>
      <div class="chips">
        <button class="chip ghost" data-act="addEvent" data-label="Sell or downsize home" data-amount="150000">+ Sell or downsize home</button>
        <button class="chip ghost" data-act="addEvent" data-label="Expected inheritance" data-amount="50000">+ Expected inheritance</button>
        <button class="chip ghost" data-act="addEvent" data-label="Large purchase" data-amount="-30000">+ Large purchase (car, roof)</button>
        <button class="chip ghost" data-act="addEvent" data-label="Help family" data-amount="-25000">+ Help family (college, wedding)</button>
      </div>
    </div>

    <div class="card"><h2>Health care in retirement</h2>
      ${S.retireAge < 65 ? `<div class="box" style="background:var(--amber-tint);border:1px solid var(--amber-line)"><span class="lbl" style="margin:0">Health insurance from ${S.retireAge} until Medicare at 65</span>
        <div class="row">${moneyIn('health.pre65', '', { cls: 'w-md', aria: 'Yearly health insurance cost before 65' })}<span class="hint" style="margin:0">a year, today’s dollars. Marketplace premiums vary widely by state and income.</span></div></div>` : ''}
      <div class="callout"><span style="font-size:14px;flex:1 1 300px">From 65 you’ll have Medicare. Typical premiums and out-of-pocket costs run about ${usd(COSTS.medicareTypical)} a year. Make sure your goal covers this.</span><span class="v">~${usd(COSTS.medicareTypical)} /yr</span></div>
      <div><span class="lbl">Set money aside for long-term care?</span><div class="chips">${chip('health.ltc', true, `Yes, ${usd(COSTS.ltcReserve)} at ${COSTS.ltcAge}`)}${chip('health.ltc', false, 'No')}</div>
        ${help('What is long-term care?', 'Help with daily living, like bathing or dressing, at home or in a facility. Medicare mostly doesn’t pay for it. Many people need some, often in their 80s, and a year in a nursing home can cost over $100,000.')}</div>
    </div>

    <div class="card"><h2>Your home and what you leave behind</h2>
      <div><span class="lbl">Do you have a mortgage?</span><div class="chips">${chip('home.hasMortgage', true, 'Yes')}${chip('home.hasMortgage', false, 'No')}</div></div>
      ${S.home.hasMortgage ? `<div class="grid"><div>${intIn('home.payoffAge', 'Paid off at age')}<p class="hint">If that’s after you retire, your spending drops by the payment from then on.</p></div><div>${moneyIn('home.payment', 'Monthly payment')}</div></div>` : ''}
      <div class="grid"><div><span class="lbl">Count home equity as</span><div class="chips">${chip('home.equityAs', 'reserve', 'Emergency reserve')}${chip('home.equityAs', 'ignore', 'Ignore it')}</div><p class="hint">We don’t spend your home in the plan. It’s a backstop for long-term care or bad markets.</p></div>
        <div>${moneyIn('legacy', 'Money to leave to heirs or charity')}<p class="hint">Today’s dollars, not counting your home. Lowers the income your savings can pay.</p></div></div>
    </div>

    ${navRow('savings', 'plan', 'See my plan →')}
  </section>${side()}</div>${mbar('plan', 'See my plan →')}</main>`;
}

// ---------------------------------------------------------------- results
function computeAll(inp) {
  const key = JSON.stringify({ ...inp, _done: 0, _example: 0 });
  if (ui.cache.key === key) return ui.cache.val;
  const pr = E.project(inp);
  const sim = E.simulate(inp, { proj: pr, bands: true, paths: 2000 });
  const e75 = E.extraForProbability(inp, 0.75, { proj: pr });
  const e90 = E.extraForProbability(inp, 0.90, { proj: pr });
  const simExtra = pr.extraNeeded ? E.simulate(inp, { proj: pr, extra: pr.extraNeeded, paths: 2000, seed: 777 }).pGoal : null;
  const tax = E.firstYearTaxes(inp, pr);
  const cmp = E.claimComparison(inp);
  const cutPr = E.project(inp, { ssCut: true });
  const cutSim = E.simulate(inp, { proj: cutPr, ssCut: true, paths: 1500 });
  const later = inp.retireAge < 75 ? E.project({ ...inp, retireAge: inp.retireAge + 1, ss: { ...inp.ss, claimAge: Math.max(inp.ss.claimAge, inp.retireAge + 1) } }) : null;
  const claim70 = E.effectiveClaimAge(inp) < 70 ? E.project({ ...inp, ss: { ...inp.ss, claimAge: 70 } }) : null;
  const val = { pr, sim, e75, e90, simExtra, tax, cmp, cutPr, cutSim, later, claim70 };
  ui.cache = { key, val };
  return val;
}

function kpi(cls, k, v, f, s) { return `<div class="kpi ${cls}"><div class="k">${k}</div><div class="v">${v}</div>${f ? `<div class="f">${f}</div>` : ''}${s ? `<div class="s">${s}</div>` : ''}</div>`; }

function viewPlan() {
  const C = computeAll(S);
  const { pr, sim, tax, cmp } = C;
  const ry = retireYear();
  const ahead = pr.gap >= 0;
  const pG = Math.round(sim.pGoal * 100);
  const title = ahead ? 'You’re on track to reach your goal' : `You’re on track for ${pctInt(pr.coverage)} of your goal`;
  const gapF = fut(pr.gap);
  const curPct = S.contrib.mode === 'pct' ? S.contrib.pct : S.contrib.dollar / S.salary;
  const f = pr.first;
  const tot = f.savings + f.ss + f.pen + f.streams || 1;
  const srcRows = [['Savings withdrawals', f.savings, 'var(--c-sav)'], ['Social Security', f.ss, 'var(--c-ss)'], ['Pension', f.pen, 'var(--c-pen)'], ['Other income', f.streams, 'var(--c-oth)']].filter((r) => r[1] > 0.5);
  const ladder = [['Today’s path', sim.pGoal, 'var(--amber)']];
  if (pr.extraNeeded && C.simExtra != null) ladder.push([`+${money(pr.extraNeeded)} a year`, C.simExtra, '#7FB89F']);
  if (C.e75) ladder.push([`+${money(C.e75)} a year`, 0.75, '#3D8A68']);
  if (C.e90) ladder.push([`+${money(C.e90)} a year`, 0.90, 'var(--green)']);
  const guaranteed = pr.first.ss + pr.first.pen + pr.first.streams;
  const ways = [];
  if (!ahead && pr.extraNeeded) ways.push([`Save ${monthly(pr.extraNeeded)} more a month`, 'Reaches your full goal in average markets', { 'contrib.pct': Math.min(0.3, curPct + pr.extraNeeded / S.salary) }]);
  if (C.later) ways.push([`Work one more year (to ${S.retireAge + 1})`, `Gets you to ${money(C.later.k)} a year (${pctInt(C.later.coverage)} of goal)`, { retireAge: S.retireAge + 1 }]);
  if (C.claim70) ways.push(['Claim Social Security at 70', `Gets you to ${money(C.claim70.k)} a year: a bigger check for life, with savings covering the wait`, { 'ss.claimAge': 70 }]);
  if (!ahead) ways.push([`Lower your goal to ${money(pr.k)}`, 'What your current path already supports', { goal: r100(pr.k) }]);
  const done = S._done || {};
  const plan = E.actionPlan(S, pr, sim, C);
  return `<main class="page" id="main"><div class="stack">
    <div class="row between" style="align-items:flex-end"><div><h1>${title}</h1>
      <p class="lede">You told us you’d need ${money(S.goal)} a year to live comfortably. On your current path you’ll retire in ${ry} at ${pr.R} with ${money(pr.k)} a year, and a ${pG}% chance of fully reaching your goal.</p>
      ${help('Today’s dollars vs. future dollars?', `Big numbers are in today’s dollars: what they’d buy now. Below each is the same amount in ${ry} dollars, after ${pr.n} years of ${pct(ECON.inflation, 1)} inflation. Future dollars are what you’ll actually see on statements.`)}</div>
      <div class="row noprint" style="gap:8px"><a class="chip" href="#/about">Edit my answers</a><a class="chip" href="#/whatif">What-if scenarios</a><button class="chip" data-act="print">Print / PDF</button></div></div>

    <div class="kpis">
      ${kpi('', 'On track for, first year', money(pr.k), `${money(fut(pr.k))} <span>in ${ry} dollars</span>`, `Your goal: ${money(S.goal)} (${money(fut(S.goal))} in ${ry})`)}
      ${kpi('', `Nest egg at ${pr.R}`, big(pr.egg), `${big(fut(pr.egg))} <span>in ${ry} dollars</span>`, 'All accounts combined')}
      ${ahead ? kpi('good', 'Above your goal by', `+${money(pr.gap)}<small> /yr</small>`, `+${money(gapF)} <span>in ${ry} dollars</span>`, 'In average markets')
              : kpi('warn', `Short of your ${money(S.goal)} goal`, `${money(pr.gap)}<small> /yr</small>`, `${money(gapF)} <span>in ${ry} dollars</span>`, `You’re on track for ${pctInt(pr.coverage)} of it`)}
      ${ahead || pr.extraNeeded == null ? kpi('good', 'Chance of reaching your goal', `${pG}%`, '', 'Across 2,000 simulated markets')
              : kpi('good', 'To close the gap, save', `+${money(pr.extraNeeded)}<small> /yr</small>`, `≈ ${monthly(pr.extraNeeded)}/mo <span>starting now</span>`, `Raise your savings from ${pct(curPct)} to ${pct(curPct + pr.extraNeeded / S.salary)} of pay. Closes the gap in average markets.`)}
    </div>

    <div class="card" style="flex-direction:row;flex-wrap:wrap;gap:28px;align-items:center">
      <div style="flex:1 1 300px;display:flex;flex-direction:column;gap:10px">
        <div class="kpi" style="border:0;padding:0"><div class="k">Chance of reaching your goal</div></div>
        <div class="row" style="align-items:baseline"><span class="big-pct">${pG}%</span><span style="color:var(--ink-3)">on your current path</span></div>
        <div class="bar"><div style="width:${pG}%;background:${pG >= 75 ? 'var(--green)' : 'var(--amber)'}"></div></div>
        <p class="hint" style="margin:0">How often your savings could pay your full ${money(S.goal)} goal every year through ${pr.P}, across 2,000 simulated markets.</p>
        ${help('What does this mean?', `We replay your plan through thousands of random sequences of good and bad market years. ${pG}% means you could live on your full goal through ${pr.P} in ${pG} out of 100 of them. In the rest you’d need to trim spending at some point. Many planners aim for 75–90%. Even in bad markets, Social Security, pensions and other income keep paying about ${money(guaranteed)} a year.`)}
      </div>
      <div style="flex:1 1 380px;display:flex;flex-direction:column;gap:10px">
        <p style="font-weight:600">${pG >= 90 ? 'You’re in great shape' : 'Raise your odds by saving more each year'}</p>
        <div class="ladder">${ladder.map(([l, p, c]) => `<div class="r"><span>${l}</span><div class="bar"><div style="width:${p * 100}%;background:${c}"></div></div><strong>${Math.round(p * 100)}%</strong></div>`).join('')}</div>
        ${C.e90 && C.e90 + (S.contrib.mode === 'pct' ? S.contrib.pct * S.salary : S.contrib.dollar) > LIMITS.k401 ? `<p class="hint" style="margin:0">Larger amounts would go past the ${usd(LIMITS.k401)} 401(k) limit, so part would go into an IRA or brokerage account.</p>` : ''}
        <p class="hint" style="margin:0">Your savings last to ${pr.P} at your on-track income of ${money(pr.k)} in ${pctInt(sim.pOnTrack)} of markets.${sim.weakDepletionAge < 999 ? ` In a weak market (1 in 10), they run out at ${sim.weakDepletionAge}.` : ''} <a href="#/whatif">Try changes</a></p>
      </div>
    </div>

    <div class="row" style="align-items:stretch;gap:16px">
      <div class="card" style="flex:1 1 420px">
        <div><h2>Where your first-year income comes from</h2><p class="hint" style="margin-top:4px">Age ${pr.R} · ${money(tot)} today’s dollars (${money(fut(tot))} in ${ry})</p></div>
        <div class="stackbar" role="img" aria-label="${srcRows.map((r) => `${r[0]} ${Math.round(r[1] / tot * 100)}%`).join(', ')}">${srcRows.map((r) => `<div style="width:${r[1] / tot * 100}%;background:${r[2]}"></div>`).join('')}</div>
        <table class="src"><thead><tr><th>Source</th><th>Share</th><th>Today’s $</th><th>${ry} $</th></tr></thead><tbody>
          ${srcRows.map((r) => `<tr><td><span class="sw" style="background:${r[2]};margin-right:8px"></span>${r[0]}</td><td class="muted">${Math.round(r[1] / tot * 100)}%</td><td><strong>${money(r[1])}</strong></td><td class="muted">${money(fut(r[1]))}</td></tr>`).join('')}
        </tbody></table>
        ${S.pension.has && !S.pension.cola ? '<p class="hint" style="margin:0">Your pension has no cost-of-living raise, so it buys a little less each year.</p>' : ''}
      </div>
      <div class="card" style="flex:1 1 420px"><h2>${ahead ? 'Ways to retire sooner or safer' : 'Ways to close the gap'}</h2>
        <div class="ways">${ways.map(([t, d, patch]) => `<div class="way"><div><strong>${t}</strong><p>${d}</p></div><button class="chip noprint" data-act="tryWay" data-patch='${esc(JSON.stringify(patch))}'>Try it</button></div>`).join('')}</div>
        <a class="btn noprint" href="#/whatif">Build your own scenario →</a>
      </div>
    </div>

    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:16px">
      <div class="card"><div class="kpi" style="border:0;padding:0"><div class="k">After taxes, first year</div><div class="v">${money(tax.afterTax)}</div><div class="f">${money(fut(tax.afterTax))} <span>in ${ry} dollars</span></div></div>
        <div style="display:flex;flex-direction:column;gap:8px;font-size:14px;color:var(--ink-2);border-top:1px solid var(--line);padding-top:12px">
          <div class="row between"><span>Est. federal income tax</span><span>−${money(tax.federal)} (${pctInt(tax.federal / Math.max(1, pr.k))})</span></div>
          <div class="row between"><span>State tax</span>${S.state ? `<span>−${money(tax.state)} (${pct(tax.stateRate, 1)} est.)</span>` : '<a href="#/about">Add your state</a>'}</div>
          <div class="row between"><span>Tax-free Roth withdrawals</span><span>${money(tax.rothFree)}</span></div></div>
        <p class="hint" style="margin:0">Simplified: 2026 federal brackets for a single filer. Up to 85% of Social Security is taxable; pre-tax withdrawals are fully taxable.</p></div>
      <div class="card"><div class="kpi" style="border:0;padding:0"><div class="k">Health care</div><div class="v">~${usd(COSTS.medicareTypical)}<small> /yr</small></div><div class="f">~${money(fut(COSTS.medicareTypical, 65))} <span>in ${PLAN_YEAR + 65 - S.age} dollars</span></div></div>
        <p class="hint" style="margin:0">Typical Medicare premiums, a Medigap plan and out-of-pocket costs from 65: about ${pctInt(COSTS.medicareTypical / S.goal)} of your goal. Make sure your goal covers it.${pr.R < 65 ? ` Before Medicare we add ${money(S.health.pre65)} a year for health insurance.` : ''}${S.health.ltc ? ` We set aside ${usd(COSTS.ltcReserve)} for long-term care at ${COSTS.ltcAge}.` : ''}</p></div>
      <div class="card warn"><div class="kpi" style="border:0;padding:0;background:none"><div class="k">Stress test: Social Security cut</div><div class="v">${money(C.cutPr.k)}</div><div class="f">${money(fut(C.cutPr.k))} <span>in ${ry} dollars</span></div></div>
        <p class="hint" style="margin:0">If benefits are cut to 80% from 2034, ${C.cutPr.gap < 0 ? `you’d be ${money(-C.cutPr.gap)} a year short of your goal. Closing it would take about ${money(C.cutPr.extraNeeded || 0)}/yr more in savings.` : 'you’d still meet your goal in average markets.'} Your chance of reaching your goal would be ${pctInt(C.cutSim.pGoal)}.</p>
        ${help('Why might Social Security be cut?', 'More retirees and fewer workers per retiree mean payroll taxes won’t cover full benefits. The trust funds are projected to run low in the early 2030s. Congress has fixed shortfalls before, but no one knows how. Testing a cut shows how much risk you’re carrying.')}</div>
    </div>

    <div class="card"><div><h2>When should you claim Social Security?</h2><p class="hint" style="margin-top:4px">Your benefit in today’s dollars, by claiming age. Your plan assumes ${pr.claim}.</p></div>
      <div class="ss3">${cmp.options.map((o) => `<div class="${Math.abs(o.age - pr.claim) < 0.01 ? 'on' : ''}"><strong>Claim at ${o.age % 1 ? o.age.toFixed(1) : o.age}${Math.abs(o.age - pr.claim) < 0.01 ? ' <span style="font-weight:500;color:var(--green)">· your plan</span>' : ''}</strong>
        <span class="m">${usd(o.monthly)}<span style="font-size:15px;font-weight:500"> /mo</span></span>
        <span class="hint" style="margin:0">${o.factor < 1 ? `${Math.round((1 - o.factor) * 100)}% less, for life` : o.factor > 1 ? `${Math.round((o.factor - 1) * 100)}% more, for life` : 'Full benefit'}</span>
        <span style="font-size:14px;margin-top:6px">Total by ${pr.P}: <strong>${big(o.lifetime)}</strong></span></div>`).join('')}</div>
      <p class="hint" style="margin:0">${cmp.be62 ? `Waiting until full retirement age beats claiming at 62 if you live past about ${Math.round(cmp.be62)}. ` : ''}${cmp.be70 ? `Waiting until 70 beats full retirement age past about ${Math.round(cmp.be70)}. ` : ''}The bigger check also protects you if you live a long time.</p></div>

    <div class="card"><div class="row between" style="align-items:flex-end"><div><h2>Your action plan</h2><p class="hint" style="margin-top:4px">Most important first. Tick them off as you go.</p></div><span class="hint">${plan.filter((p) => done[p.t]).length} of ${plan.length} done</span></div>
      <div class="stack" style="gap:10px">${plan.map((p) => `<label class="todo ${done[p.t] ? 'done' : ''}"><input type="checkbox" data-act="todo" data-t="${esc(p.t)}" ${done[p.t] ? 'checked' : ''}><span><strong>${p.t}</strong><small>${p.d}</small></span></label>`).join('')}</div></div>

    <div class="row between" style="margin-top:8px"><h2 style="font-family:var(--display);font-size:26px">Year by year</h2>
      <div class="row noprint" role="group" aria-label="Show charts in" style="gap:8px"><span class="hint" style="margin:0">Show charts in</span>
        <button class="chip" data-act="dollars" data-v="today" aria-pressed="${ui.dollars === 'today'}">Today’s dollars</button><button class="chip" data-act="dollars" data-v="future" aria-pressed="${ui.dollars === 'future'}">Future dollars</button></div></div>
    ${incomeChart(pr)}
    ${eggChart(pr, sim)}

    <details class="card" style="padding:20px 24px"><summary style="font-weight:600;cursor:pointer;min-height:28px">Assumptions behind this plan</summary>
      <div class="grid sm" style="margin-top:14px;font-size:14px;color:var(--ink-2);gap:10px 24px">
        <span>Inflation: ${pct(ECON.inflation, 1)} a year</span><span>Raises: ${pct(S.raise, 1)} a year</span>
        <span>Return before retirement: ${pct(E.returnAt(S, S.age, false).nominal, 1)} after fees</span><span>Return in retirement: ${pct(E.returnAt(S, pr.R, true).nominal, 1)} after fees</span>
        <span>Fees: ${pct(S.invest.fee, 2)} a year</span><span>Money lasts through age ${pr.P}</span>
        <span>Social Security: ${S.ss.mode === 'statement' ? 'your statement' : 'SSA formula estimate'}, claimed at ${pr.claim}${S.ss.cut ? ', cut to 80% from 2034' : ''}</span>
        <span>Spending: ${S.spending === 'front' ? 'higher early, easing from 75' : 'steady, rising with prices'}</span>
        <span>In average markets, savings are used up by ${pr.P}${S.legacy ? `, leaving ${money(S.legacy)}` : ''}</span>
        <span>Chance of success: 2,000 market simulations</span>
        <span>Taxes: 2026 federal brackets, single filer</span>
        <span>Estimates for planning, not guarantees or advice</span>
      </div></details>
  </div></main>`;
}

function niceMax(m) {
  if (m <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(m)));
  for (const k of [1, 1.2, 1.6, 2, 2.4, 3.2, 4, 6, 8, 10]) if (k * p >= m) return k * p;
  return 10 * p;
}
function incomeChart(pr) {
  const F = (age) => (ui.dollars === 'future' ? E.inflationFactor(age - S.age) : 1);
  const rows = pr.rows.map((r) => { const f = F(r.age); return { age: r.age, sav: r.savings * f, ss: r.ss * f, pen: r.pen * f, oth: r.streams * f, goal: r.goalNeed * f }; });
  const mx = niceMax(Math.max(...rows.map((r) => Math.max(r.sav + r.ss + r.pen + r.oth, r.goal))) * 1.02);
  const H = 260;
  const step = rows.length > 30 ? 10 : 5;
  const cols = rows.map((r) => `<div class="col" title="Age ${r.age}: ${money(r.sav + r.ss + r.pen + r.oth)}">
      <i style="height:${r.sav / mx * 100}%;background:var(--c-sav)"></i><i style="height:${r.ss / mx * 100}%;background:var(--c-ss)"></i><i style="height:${r.oth / mx * 100}%;background:var(--c-oth)"></i><i style="height:${r.pen / mx * 100}%;background:var(--c-pen)"></i>
      <span class="goal" style="bottom:${r.goal / mx * 100}%"></span></div>`).join('');
  const labels = rows.map((r, i) => `<span>${i === 0 || r.age % step === 0 || i === rows.length - 1 ? r.age : ''}</span>`).join('');
  const table = rows.map((r) => `<tr><td>${r.age}</td><td>${money(r.sav)}</td><td>${money(r.ss)}</td><td>${money(r.pen)}</td><td>${money(r.oth)}</td><td>${money(r.sav + r.ss + r.pen + r.oth)}</td><td>${money(r.goal)}</td></tr>`).join('');
  return `<div class="card"><div class="row between" style="align-items:flex-end"><div><h2>Your income every year of retirement</h2><p class="hint" style="margin-top:4px">Ages ${pr.R}–${pr.P} · ${ui.dollars === 'future' ? 'future dollars' : 'today’s dollars'}</p></div>
    <div class="legend"><span><i class="sw" style="background:var(--c-sav)"></i>Savings</span><span><i class="sw" style="background:var(--c-ss)"></i>Social Security</span><span><i class="sw" style="background:var(--c-oth)"></i>Other income</span><span><i class="sw" style="background:var(--c-pen)"></i>Pension</span><span><i style="width:18px;border-top:2px dashed var(--amber-ink)"></i>Your goal</span></div></div>
    <div class="chart" role="img" aria-label="Stacked bar chart of income by source from age ${pr.R} to ${pr.P}">
      <div class="yax" style="height:${H}px">${[1, 0.75, 0.5, 0.25, 0].map((k) => `<span>${short(mx * k)}</span>`).join('')}</div>
      <div class="plot"><div class="bars" style="height:${H}px">${cols}</div><div class="xax">${labels}</div></div></div>
    <p class="hint" style="margin:0">${ui.dollars === 'future' ? 'In future dollars, income grows each year to keep up with prices. A pension without a cost-of-living raise stays flat.' : 'The dashed marks show your goal each year. Savings fill whatever Social Security, pensions and other income don’t cover.'}</p>
    <details class="table"><summary>Show the numbers</summary><div class="scroll"><table class="data"><thead><tr><th>Age</th><th>Savings</th><th>Social Security</th><th>Pension</th><th>Other</th><th>Total</th><th>Goal</th></tr></thead><tbody>${table}</tbody></table></div></details></div>`;
}
function eggChart(pr, sim) {
  const F = (age) => (ui.dollars === 'future' ? E.inflationFactor(age - S.age) : 1);
  const pts = pr.path.map((p) => ({ age: p.age, v: p.bal * F(p.age) }));
  const bands = (sim.bands || []).map((b) => ({ age: b.age, lo: b.p10 * F(b.age), hi: b.p90 * F(b.age) }));
  const mx = niceMax(Math.max(...pts.map((p) => p.v), ...bands.map((b) => b.hi)) * 1.02);
  const a0 = pts[0].age, a1 = pts[pts.length - 1].age, W = 1000, H = 240;
  const X = (a) => ((a - a0) / (a1 - a0)) * W, Y = (v) => H - (v / mx) * H;
  const line = pts.map((p) => `${X(p.age).toFixed(1)},${Y(p.v).toFixed(1)}`).join(' ');
  const band = bands.length ? bands.map((b) => `${X(b.age).toFixed(1)},${Y(b.hi).toFixed(1)}`).join(' ') + ' ' + bands.slice().reverse().map((b) => `${X(b.age).toFixed(1)},${Y(b.lo).toFixed(1)}`).join(' ') : '';
  const peak = pts.reduce((m, p) => (p.v > m.v ? p : m), pts[0]);
  const ticks = [...new Set([a0, ...[50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100, 105].filter((a) => a > a0 + 3 && a < a1 - 3 && Math.abs(a - pr.R) > 3), pr.R, a1])].sort((x, y) => x - y);
  const table = pts.filter((p, i) => i % 1 === 0).map((p) => `<tr><td>${p.age}</td><td>${money(p.v)}</td></tr>`).join('');
  return `<div class="card egg"><div class="row between" style="align-items:flex-end"><div><h2>Your nest egg over time</h2><p class="hint" style="margin-top:4px">Grows until ${pr.R}, then pays you through ${pr.P} · ${ui.dollars === 'future' ? 'future dollars' : 'today’s dollars'}</p></div>
      <div class="legend"><span><i style="width:18px;border-top:3px solid var(--green)"></i>Average markets</span><span><i class="sw" style="background:#CFE3D9"></i>8 in 10 markets</span></div></div>
    <div class="chart"><div class="yax" style="height:${H}px">${[1, 0.75, 0.5, 0.25, 0].map((k) => `<span>${short(mx * k)}</span>`).join('')}</div>
      <div class="plot"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" height="${H}" role="img" aria-label="Nest egg grows to ${big(peak.v)} at ${peak.age}, then is drawn down through ${pr.P}">
        ${[0.25, 0.5, 0.75].map((k) => `<line x1="0" x2="${W}" y1="${H * k}" y2="${H * k}" stroke="#EEF1EF"/>`).join('')}
        <line x1="${X(pr.R)}" x2="${X(pr.R)}" y1="0" y2="${H}" stroke="#C9D3CE" stroke-dasharray="4 4"/>
        ${band ? `<polygon points="${band}" fill="#CFE3D9" opacity="0.8"/>` : ''}
        <polyline points="${line}" fill="none" stroke="#1F5F4A" stroke-width="3" vector-effect="non-scaling-stroke"/></svg>
        <div class="xpos">${ticks.map((a) => `<span style="left:${(X(a) / W) * 100}%;${a === a0 ? 'transform:none' : a === a1 ? 'transform:translateX(-100%)' : ''}${a === pr.R ? ';font-weight:600;color:var(--ink)' : ''}">${a === pr.R ? `${a} · retire` : a}</span>`).join('')}</div></div></div>
    <p class="hint" style="margin:0">Peak <strong style="color:var(--ink)">${big(peak.v)}</strong> at ${peak.age}. The shaded band shows where your savings land in 8 of 10 simulated markets.</p>
    <details class="table"><summary>Show the numbers</summary><div class="scroll"><table class="data" style="min-width:240px"><thead><tr><th>Age</th><th>Nest egg (average markets)</th></tr></thead><tbody>${table}</tbody></table></div></details></div>`;
}

// ---------------------------------------------------------------- what-if
function viewWhatIf() {
  if (!ui.wi) ui.wi = clone(S);
  const W = ui.wi;
  const le = lifeExpectancyAge(W.age, W.sex);
  const cur = W.contrib.mode === 'pct' ? W.contrib.pct : W.contrib.dollar / W.salary;
  const wchip = (f, v, l) => `<button class="chip" data-act="wset" data-f="${f}" data-val='${esc(JSON.stringify(v))}' aria-pressed="${JSON.stringify(getPath(W, f)) === JSON.stringify(v)}">${l}</button>`;
  const slider = (id, label, f, min, max, step, val, left, right) => `<div style="display:flex;flex-direction:column;gap:6px">
      <div class="rh"><label class="lbl" for="${id}" style="margin:0;font-size:15px">${label}</label><span class="rv" id="${id}-v"></span></div>
      <input class="rng" id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${val}" data-w="${f}">
      <div class="rs"><span>${left}</span><span>${right}</span></div></div>`;
  return `<main class="page" id="main"><div class="stack">
    <div class="row between" style="align-items:flex-end"><div><h1>What if…?</h1><p class="lede">Move a slider and the results update right away. Your plan doesn’t change until you choose “Make this my plan.”</p></div>
      <div class="row noprint" style="gap:8px"><a class="chip" href="#/plan">← Back to my plan</a><button class="chip" data-act="wreset">Reset</button><button class="chip on" data-act="wapply">Make this my plan</button></div></div>
    <div class="row" style="align-items:flex-start;gap:24px">
      <section class="card" style="flex:1 1 440px;gap:24px">
        ${slider('w-c', 'You save each year', '_savePct', 0, 30, 0.5, +(cur * 100).toFixed(1), '0%', '30% of pay')}
        ${slider('w-r', 'Retire at', 'retireAge', Math.max(W.age + 1, 50), 75, 1, W.retireAge, Math.max(W.age + 1, 50), 75)}
        ${slider('w-cl', 'Claim Social Security at', 'ss.claimAge', 62, 70, 1, W.ss.claimAge, 62, 70)}
        ${slider('w-g', 'Comfortable-income goal', 'goal', 20000, Math.max(250000, W.goal), 500, W.goal, '$20k', 'today’s dollars')}
        ${slider('w-p', 'Make money last until', '_planAge', Math.max(W.retireAge + 5, 80), 105, 1, E.planAge(W), Math.max(W.retireAge + 5, 80), 105)}
        ${slider('w-l', 'Leave behind for heirs', 'legacy', 0, 1000000, 25000, W.legacy || 0, '$0', '$1M')}
        <div><span class="lbl">Social Security</span><div class="chips">${wchip('ss.cut', false, 'Full benefits')}${wchip('ss.cut', true, 'Cut to 80% from 2034')}</div></div>
        <div><span class="lbl">Yearly investment fees</span><div class="chips">${[0.001, 0.002, 0.005, 0.01].map((x) => wchip('invest.fee', x, pct(x, 1))).join('')}</div></div>
        <div><span class="lbl">Investment mix before retirement</span><div class="chips">${Object.entries(MIXES).map(([k, m]) => `<button class="chip" data-act="wmix" data-mix="${k}" aria-pressed="${W.invest.mode === 'preset' && W.invest.preset === k}">${m.label}</button>`).join('')}</div></div>
      </section>
      <section style="flex:1 1 440px;min-width:0;display:flex;flex-direction:column;gap:16px" id="wi-out" aria-live="polite"></section>
    </div></div></main>`;
}
let wiTimer = null;
function scheduleWhatIf() { clearTimeout(wiTimer); wiTimer = setTimeout(updateWhatIf, 60); }
function updateWhatIf() {
  const W = ui.wi; if (!W) return;
  const out = document.getElementById('wi-out'); if (!out) return;
  const pr = E.project(W);
  const sim = E.simulate(W, { proj: pr, paths: 1200 });
  const ry = PLAN_YEAR + pr.n;
  const cur = W.contrib.mode === 'pct' ? W.contrib.pct : W.contrib.dollar / W.salary;
  const setV = (id, v) => { const n = document.getElementById(id); if (n) n.textContent = v; };
  setV('w-c-v', `${pct(cur, 1)} · ${money(cur * W.salary)}`);
  setV('w-r-v', String(W.retireAge)); setV('w-cl-v', String(E.effectiveClaimAge(W)));
  setV('w-g-v', money(W.goal)); setV('w-p-v', String(pr.P)); setV('w-l-v', W.legacy ? short(W.legacy) : 'None');
  const f = pr.first, tot = f.savings + f.ss + f.pen + f.streams || 1;
  const pG = Math.round(sim.pGoal * 100);
  const limitNote = cur * W.salary > LIMITS.k401 ? `<p class="hint" style="margin:0;color:#9A3B0B">That’s over the 2026 401(k) limit of ${usd(LIMITS.k401)}; the rest would go to an IRA or brokerage account.</p>` : '';
  let advice;
  if (pr.gap >= 0 && sim.pGoal >= 0.75) advice = 'This scenario meets your goal with solid confidence. You could keep it, or try retiring a little earlier.';
  else if (pr.gap >= 0) advice = `This meets your goal in average markets, with a ${pG}% chance overall. Saving a bit more or working a bit longer would add a cushion.`;
  else advice = `To reach your goal in average markets, save about ${money(pr.extraNeeded || 0)} more a year (≈ ${monthly(pr.extraNeeded || 0)}/mo), retire later, or lower your goal.`;
  out.innerHTML = `<div class="dark">
      <div><div class="k">On track for, first year</div><div class="v">${money(pr.k)}</div><div class="f">${money(fut(pr.k, pr.R))} in ${ry} dollars</div></div>
      <div><div class="k">Nest egg at ${pr.R}</div><div class="v">${big(pr.egg)}</div><div class="f">${big(fut(pr.egg, pr.R))} in ${ry} dollars</div></div>
      <div><div class="k">${pr.gap >= 0 ? 'Above your goal' : 'Short of your goal'}</div><div class="v" style="color:${pr.gap >= 0 ? 'var(--mint)' : '#F5C26B'}">${pr.gap >= 0 ? '+' : ''}${money(pr.gap)}</div><div class="f">Goal ${money(W.goal)} · on track for ${pctInt(pr.coverage)}</div></div>
      <div><div class="k">Chance of reaching your goal</div><div class="v">${pG}%</div><div class="meter"><div style="width:${pG}%"></div></div><div class="f">Savings last at ${money(pr.k)}: ${pctInt(sim.pOnTrack)} of markets</div></div>
    </div>
    ${limitNote}
    <div class="card"><strong>First-year income by source</strong>
      <div class="stackbar" style="height:32px">${[[f.savings, 'var(--c-sav)'], [f.ss, 'var(--c-ss)'], [f.streams, 'var(--c-oth)'], [f.pen, 'var(--c-pen)']].map(([v, c]) => `<div style="width:${v / tot * 100}%;background:${c}"></div>`).join('')}</div>
      <div class="grid sm" style="gap:8px 16px;font-size:14px">
        <span class="row between" style="gap:8px"><span><i class="sw" style="background:var(--c-sav);margin-right:6px"></i>Savings</span><strong>${money(f.savings)}</strong></span>
        <span class="row between" style="gap:8px"><span><i class="sw" style="background:var(--c-ss);margin-right:6px"></i>Social Security</span><strong>${money(f.ss)}</strong></span>
        <span class="row between" style="gap:8px"><span><i class="sw" style="background:var(--c-oth);margin-right:6px"></i>Other income</span><strong>${money(f.streams)}</strong></span>
        <span class="row between" style="gap:8px"><span><i class="sw" style="background:var(--c-pen);margin-right:6px"></i>Pension</span><strong>${money(f.pen)}</strong></span></div>
      ${pr.claim > pr.R ? `<p class="hint" style="margin:0">You retire before claiming Social Security, so savings cover the gap from ${pr.R} to ${pr.claim}.</p>` : ''}</div>
    <div class="card tint"><p>${advice}</p></div>`;
}

// ---------------------------------------------------------------- events
document.addEventListener('input', (e) => {
  const w = e.target.closest('[data-w]');
  if (w && ui.wi) { applyW(w.dataset.w, Number(w.value)); scheduleWhatIf(); return; }
  const el = e.target.closest('[data-f]'); if (!el || el.dataset.act) return;
  if (el.tagName === 'SELECT' || el.type === 'checkbox') return; // handled on change
  setPath(S, el.dataset.f, parseVal(el)); save(); ui.cache = {}; scheduleLive();
});
document.addEventListener('change', (e) => {
  const up = e.target.closest('[data-act="upload"]');
  if (up) { const file = up.files[0]; if (!file) return; file.text().then((t) => { try { S = merge(E.defaultInputs(), JSON.parse(t)); S._example = false; save(); ui.cache = {}; render(); } catch { alertBox('That file doesn’t look like a saved plan.'); } }); return; }
  const todo = e.target.closest('[data-act="todo"]');
  if (todo) { S._done = S._done || {}; S._done[todo.dataset.t] = todo.checked; save(); todo.closest('.todo').classList.toggle('done', todo.checked); return; }
  const el = e.target.closest('[data-f]'); if (!el) return;
  setPath(S, el.dataset.f, parseVal(el)); save(); ui.cache = {};
  if (el.tagName === 'SELECT' || (el.dataset.re && el.type !== 'text')) keepScroll(render); else updateLive();
});
document.addEventListener('focusout', (e) => {
  const el = e.target.closest('[data-f][data-t]'); if (!el) return;
  const v = getPath(S, el.dataset.f);
  if (el.dataset.t === 'money') el.value = v ? usd(v) : (el.placeholder ? '' : '$0');
  if (el.dataset.t === 'pct') el.value = `${+(v * 100).toFixed(2)}%`;
  if (el.dataset.f === 'age' || el.dataset.f === 'retireAge') { fixAges(); el.value = getPath(S, el.dataset.f); save(); ui.cache = {}; updateLive(); }
});
document.addEventListener('click', (e) => {
  const set = e.target.closest('[data-set]');
  if (set) { setPath(S, set.dataset.set, JSON.parse(set.dataset.val)); if (set.dataset.set === 'retireAge') fixAges(); save(); ui.cache = {}; keepScroll(render); return; }
  const a = e.target.closest('[data-act]'); if (!a) return;
  const act = a.dataset.act;
  const acts = {
    addAccount: () => S.accounts.push({ id: newId(), type: a.dataset.type, balance: 0 }),
    rmAccount: () => S.accounts.splice(+a.dataset.i, 1),
    addStream: () => S.streams.push({ id: newId(), type: a.dataset.type, amount: 0, startAge: S.retireAge, endAge: 0, inflation: true }),
    rmStream: () => S.streams.splice(+a.dataset.i, 1),
    addEvent: () => S.events.push({ id: newId(), label: a.dataset.label, age: S.retireAge + 5, amount: Number(a.dataset.amount) }),
    rmEvent: () => S.events.splice(+a.dataset.i, 1),
    mix: () => { S.invest.mode = 'preset'; S.invest.preset = a.dataset.mix; },
    use80: () => { S.goal = r100(0.8 * E.project(S).finalSalary); },
    dismissExample: () => { S._example = false; },
    clearExample: () => { S._example = false; S.accounts = []; S.streams = []; S.events = []; S.pension.has = false; S.home.hasMortgage = false; S.equity.has = false; },
    dollars: () => { ui.dollars = a.dataset.v; },
    tryWay: () => { ui.wi = clone(S); for (const [k, v] of Object.entries(JSON.parse(a.dataset.patch))) { if (k === 'contrib.pct') { ui.wi.contrib.mode = 'pct'; } setPath(ui.wi, k, v); } if (ui.wi.ss.claimAge < ui.wi.retireAge) ui.wi.ss.claimAge = Math.min(70, ui.wi.retireAge); location.hash = '#/whatif'; return 'nore'; },
    wset: () => { setPath(ui.wi, a.dataset.f, JSON.parse(a.dataset.val)); },
    wmix: () => { ui.wi.invest.mode = 'preset'; ui.wi.invest.preset = a.dataset.mix; },
    wreset: () => { ui.wi = clone(S); },
    wapply: () => { S = clone(ui.wi); save(); ui.cache = {}; location.hash = '#/plan'; return 'nore'; },
    download: () => { const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' }); const u = URL.createObjectURL(blob); const l = document.createElement('a'); l.href = u; l.download = 'my-retirement-plan.json'; l.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); return 'nore'; },
    print: () => { window.print(); return 'nore'; },
    reset: () => { if (confirmBox()) { S = E.defaultInputs(); save(); ui.cache = {}; location.hash = '#/about'; } },
    upload: () => 'nore',
    todo: () => 'nore',
  };
  if (!acts[act]) return;
  const res = acts[act]();
  if (res === 'nore') return;
  if (act.startsWith('w')) { keepScroll(() => { const keep = ui.wi; render(); ui.wi = keep; updateWhatIf(); }); return; }
  save(); ui.cache = {}; keepScroll(render);
});
function applyW(f, v) {
  const W = ui.wi;
  if (f === '_savePct') { W.contrib.mode = 'pct'; W.contrib.pct = v / 100; }
  else if (f === '_planAge') { W.cushion = v - lifeExpectancyAge(W.age, W.sex); }
  else { setPath(W, f, v); if (f === 'retireAge' && W.ss.claimAge < Math.min(v, 70)) { W.ss.claimAge = Math.min(v, 70); const cl = document.getElementById('w-cl'); if (cl) cl.value = W.ss.claimAge; } }
}
function fixAges() {
  S.age = clamp(S.age || 45, 18, 90);
  S.retireAge = clamp(S.retireAge || 67, Math.max(S.age, 40), 80);
  if (S.ss.claimAge < Math.min(S.retireAge, 70)) S.ss.claimAge = Math.max(62, Math.min(S.retireAge, 70));
}
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
function keepScroll(fn) { const y = window.scrollY; fn(); window.scrollTo(0, y); }
function confirmBox() { return window.confirm('Start over? This clears your answers from this browser.'); }
function alertBox(m) { const d = document.createElement('div'); d.className = 'banner'; d.setAttribute('role', 'alert'); d.textContent = m; app.prepend(d); setTimeout(() => d.remove(), 5000); }

render();
