# Retirement Planner

A private, no-login retirement planner. People enter a few basics in three short steps and get:

1. **On track for**: first-year retirement income on their current path (today's and future dollars)
2. **Nest egg** at retirement
3. **First-year income by source** (savings, Social Security, pension, other income)
4. **Gap or surplus** against the comfortable income *they* say they need
5. **Extra savings needed** to close the gap, plus amounts for a 75% and 90% chance of success
6. **Income every year of retirement**, by source (stacked bars, with the goal marked)
7. **Nest egg over time**, with a band showing 8 in 10 simulated markets

It also shows the chance of reaching the goal (Monte Carlo), after-tax income, a Social Security
claiming-age comparison, a Social Security cut stress test, health-care costs, an action plan and a
what-if screen with live sliders.

Everything runs in the browser. Answers are saved only in the user's browser (`localStorage`);
nothing is sent to a server. Plans can be downloaded and re-opened as a JSON file.

## Run it locally

No build step. Any static file server works:

```bash
python3 -m http.server 8080
# then open http://localhost:8080
```

(Opening `index.html` directly from disk won't work because browsers block ES modules on `file://`.)

## Tests

```bash
npm test        # node 18+; no dependencies
```

Tests cover the Social Security formula and claiming factors, tax brackets, life tables, the projection
math (income uses up savings exactly, the "extra needed" amount closes the gap), contribution limits
and the simulation.

## Publish on GitHub Pages (free)

1. Push this folder to a GitHub repository.
2. On GitHub: **Settings → Pages → Build and deployment → Source: Deploy from a branch**.
3. Pick the `main` branch and the `/ (root)` folder, then **Save**.
4. After a minute the site is live at `https://<your-username>.github.io/<repo-name>/`.

For a custom domain, add it under Settings → Pages.

## Project layout

```
index.html            page shell
css/styles.css        all styling (desktop + phone layouts, print styles)
js/assumptions.js     every planning number in one place (update yearly)
js/engine.js          the math: projection, Social Security, pension, taxes, simulation
js/app.js             screens, charts, saving/loading
tests/                engine tests (node --test)
```

## How the math works (short version)

- Everything is computed in **today's dollars** (real terms). Future dollars = today's × (1 + inflation)^years.
- **Before retirement**: each year, balances grow at the expected return for the chosen mix (after fees)
  and contributions are added (employee + match, capped at IRS limits; extra savings overflow to an IRA, then
  a brokerage account).
- **"On track for" income**: the level, inflation-adjusted spending that uses up savings exactly by the
  planning age in average markets, after Social Security, pensions, other income, one-time events,
  pre-65 health insurance, a long-term-care reserve, mortgage payoff and any legacy goal.
- **Chance of reaching your goal**: 2,000 simulated market paths with random yearly returns
  (normal, mean = expected return + σ²/2, σ from the mix). Success = savings pay the full goal every
  year through the planning age (and leave any legacy).
- **Social Security**: estimated top-35-years earnings → AIME → 2026 PIA formula, shown at today's
  wage levels like an SSA statement (conservative). Early/late claiming factors by birth year.
  Optional cut to 80% from 2034. Users can enter their statement amount instead.
- **Pension**: multiplier × average pay × years (or a stated amount); with or without COLA.
- **Taxes** (first year only): 2026 federal brackets for a single filer, standard + 65+ deduction,
  Social Security taxation using the fixed $25k/$34k thresholds, simplified gains on brokerage
  withdrawals, and an editable flat state rate.
- **Life expectancy**: SSA 2023 period life table, plus a cushion the user picks (+5/+8/+10 years).

## Yearly update (each November)

Edit `js/assumptions.js`:

- IRS: 401(k)/IRA limits and catch-ups, tax brackets, standard deduction, 65+ add-on
- SSA: bend points, taxable maximum, average wage index, latest Trustees depletion year
- Life table (SSA publishes a new period table each year)
- Return assumptions, if you want to revisit them

Then run `npm test`.

## Known limits / next steps

- Single-person planning only. Couples (spousal and survivor benefits) are the main next feature.
- Taxes are a first-year estimate, not a full year-by-year tax model.
- State tax is a flat editable rate (0% for states with no income tax).
- Equity compensation uses rough flat tax rates and counts unvested shares in full.

## Disclaimer

Educational estimates only, not financial, tax or legal advice.
