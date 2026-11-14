// Planning assumptions. Update these once a year (see README → "Yearly update").
// All dollar figures are for tax/plan year 2026 unless noted.

export const PLAN_YEAR = 2026;

export const ECON = {
  inflation: 0.024,        // SSA Trustees 2025 intermediate long-run CPI-W assumption
  awiRealGrowth: 0.012,    // average wage grows ~3.6% nominal (Trustees intermediate) ≈ 1.2% real
  awi2026: 74960,          // est. national average wage for 2026 (2024 AWI $69,846.57 grown 3.6%/yr)
  careerRealGrowth: 0.02,  // assumed real pay growth in past years (for estimating earnings history)
  ssRealWageGrowth: false, // false = conservative, benefits at today's wage levels (like SSA statements)
};

export const SOCIAL_SECURITY = {
  bend1: 1286, bend2: 7749,        // PIA bend points, first eligible 2026
  wageBase: 184500,                // 2026 taxable maximum
  depletionYear: 2034,             // 2025 Trustees: combined OASDI reserves depleted
  cutFactor: 0.8,                  // share of scheduled benefits payable after depletion (≈81%)
  taxThreshold1: 25000,            // provisional-income thresholds (single), NOT inflation-indexed
  taxThreshold2: 34000,
};

export const LIMITS = {            // 2026 IRS contribution limits (Notice 2025-67)
  k401: 24500, catchUp50: 8000, catchUp6063: 11250,
  ira: 7500, iraCatchUp50: 1100,
};

export const TAX = {               // 2026 federal, single filer (Rev. Proc. 2025-32)
  standardDeduction: 16100,
  additional65: 2050,
  brackets: [ [12400, 0.10], [50400, 0.12], [105700, 0.22], [201775, 0.24], [256225, 0.32], [640600, 0.35], [Infinity, 0.37] ],
  ltcgRate: 0.15,                  // simplified: long-term gains on taxable-account withdrawals
  taxableGainShare: 0.5,           // share of a brokerage withdrawal assumed to be gains
  rsuTax: 0.30,                    // rough tax on RSUs at vesting
  optionTax: 0.35,                 // rough tax on stock-option gains
  noIncomeTaxStates: ['AK', 'FL', 'NV', 'NH', 'SD', 'TN', 'TX', 'WA', 'WY'],
  defaultStateRate: 0.045,         // rough default; user can edit
};

// Forward-looking yearly returns (nominal, before fees) and volatility.
// Below long-run history (stocks ~10%, bonds ~5% since 1926) because valuations are high today.
export const ASSETS = {
  stocks: { r: 0.078, sd: 0.17 },
  bonds:  { r: 0.045, sd: 0.06 },
  cash:   { r: 0.030, sd: 0.01 },
  corrStocksBonds: 0.1,
};

export const MIXES = {
  conservative: { label: 'Conservative', stocks: 30, bonds: 70, cash: 0 },
  balanced:     { label: 'Balanced',     stocks: 60, bonds: 40, cash: 0 },
  growth:       { label: 'Growth',       stocks: 80, bonds: 20, cash: 0 },
  allStocks:    { label: 'All stocks',   stocks: 100, bonds: 0, cash: 0 },
};
export const RETIREMENT_MIX = { stocks: 40, bonds: 60, cash: 0 }; // "more conservative in retirement"

export const COSTS = {
  medicareTypical: 6500,   // Part B + D premiums, Medigap, out-of-pocket (rough, today's $)
  healthPre65: 9000,       // individual coverage before Medicare (rough, varies widely)
  ltcReserve: 100000,      // long-term care reserve set aside at 85 (rough)
  ltcAge: 85,
};

// SSA 2023 period life table (2025 Trustees Report): remaining life expectancy at exact age.
// Index = age - 20.
const MALE = [56.69,55.76,54.83,53.90,52.98,52.06,51.14,50.23,49.32,48.41,47.50,46.60,45.70,44.81,43.91,43.02,42.13,41.24,40.36,39.47,38.59,37.71,36.83,35.95,35.08,34.21,33.34,32.48,31.62,30.76,29.90,29.05,28.21,27.38,26.55,25.73,24.92,24.12,23.34,22.56,21.79,21.04,20.29,19.56,18.83,18.12,17.41,16.71,16.02,15.34,14.66,14.00,13.34,12.69,12.05,11.42,10.80,10.19,9.61,9.04,8.50,7.97,7.46,6.97,6.50,6.04,5.61,5.20,4.81,4.45,4.11,3.80,3.50,3.23,2.99,2.77,2.58,2.41,2.27,2.15,2.04];
const FEMALE = [61.74,60.77,59.80,58.83,57.86,56.90,55.93,54.97,54.00,53.04,52.08,51.13,50.18,49.23,48.28,47.34,46.39,45.45,44.51,43.58,42.64,41.71,40.78,39.86,38.93,38.01,37.10,36.18,35.27,34.36,33.45,32.55,31.66,30.77,29.89,29.01,28.14,27.28,26.42,25.57,24.73,23.90,23.08,22.27,21.46,20.66,19.87,19.08,18.30,17.53,16.76,16.01,15.26,14.53,13.81,13.10,12.41,11.73,11.08,10.44,9.82,9.22,8.64,8.08,7.54,7.02,6.53,6.05,5.61,5.19,4.80,4.44,4.10,3.79,3.50,3.23,2.99,2.77,2.57,2.39,2.23];

export function lifeExpectancyAge(age, sex) {
  const a = Math.max(20, Math.min(100, Math.round(age)));
  const m = MALE[a - 20], f = FEMALE[a - 20];
  const e = sex === 'male' ? m : sex === 'female' ? f : (m + f) / 2;
  return Math.round(a + e);
}

export const STATES = [
  ['AL','Alabama'],['AK','Alaska'],['AZ','Arizona'],['AR','Arkansas'],['CA','California'],['CO','Colorado'],['CT','Connecticut'],['DE','Delaware'],['DC','District of Columbia'],['FL','Florida'],['GA','Georgia'],['HI','Hawaii'],['ID','Idaho'],['IL','Illinois'],['IN','Indiana'],['IA','Iowa'],['KS','Kansas'],['KY','Kentucky'],['LA','Louisiana'],['ME','Maine'],['MD','Maryland'],['MA','Massachusetts'],['MI','Michigan'],['MN','Minnesota'],['MS','Mississippi'],['MO','Missouri'],['MT','Montana'],['NE','Nebraska'],['NV','Nevada'],['NH','New Hampshire'],['NJ','New Jersey'],['NM','New Mexico'],['NY','New York'],['NC','North Carolina'],['ND','North Dakota'],['OH','Ohio'],['OK','Oklahoma'],['OR','Oregon'],['PA','Pennsylvania'],['RI','Rhode Island'],['SC','South Carolina'],['SD','South Dakota'],['TN','Tennessee'],['TX','Texas'],['UT','Utah'],['VT','Vermont'],['VA','Virginia'],['WA','Washington'],['WV','West Virginia'],['WI','Wisconsin'],['WY','Wyoming'],
];
