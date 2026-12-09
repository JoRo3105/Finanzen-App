// Testdaten für die Finanz-App. Alles erfunden, alle Daten relativ zu heute.
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => { const d = new Date(); d.setHours(12, 0, 0, 0); return d; };
const daysAgo = n => { const d = today(); d.setDate(d.getDate() - n); return iso(d); };
const monthKey = back => { const d = today(); d.setDate(1); d.setMonth(d.getMonth() - back); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
const de = s => s.slice(8) + '.' + s.slice(5, 7) + '.' + s.slice(0, 4);

function plan(extra) {
  return Object.assign({ goalName: 'Testziel', target: 150000, startDate: monthKey(6) + '-01', years: 10, monthly: 560, returnPct: 4, income: 2000,
    startConfirmed: true, auto: { on: false, day: 1, rates: [] }, budgets: {}, incomes: {}, lastExport: iso(today()) }, extra || {});
}
function backup(parts) {
  return JSON.stringify(Object.assign({ app: 'einnahmen-ausgaben', format: 1, exported: iso(today()), plan: plan(),
    savings: { items: [] }, rules: { map: {} }, fixed: { items: [] }, extras: { items: [] }, depot: { items: [] }, months: {} }, parts));
}
// Typische Ausgaben der letzten Monate
function months(n, extraItems) {
  const m = {};
  for (let i = n - 1; i >= 0; i--) {
    const k = monthKey(i);
    m[k] = { items: [
      { id: 'n' + i, date: k + '-02', text: 'Netflix', amount: 13.99, cat: 'abos', src: 'auto' },
      { id: 'r1' + i, date: k + '-01', text: 'Rewe', amount: 40 + i, cat: 'lebensmittel', src: 'auto' },
      { id: 'r2' + i, date: k + '-01', text: 'Rewe', amount: 33 + i, cat: 'lebensmittel', src: 'auto' },
      { id: 'r3' + i, date: k + '-01', text: 'Rewe', amount: 51 + i, cat: 'lebensmittel', src: 'auto' }
    ].concat(extraItems ? extraItems(k, i) : []).filter(x => x.date <= iso(today())) };
  }
  return m;
}
async function loadBackup(page, base, json) {
  await page.goto(base);
  await page.waitForTimeout(400);
  await page.setInputFiles('#jsonFile', { name: 'sicherung.json', mimeType: 'application/json', buffer: Buffer.from(json) });
  await page.waitForTimeout(700);
}
const stored = (page, doc) => page.evaluate(d => (JSON.parse(localStorage.getItem('finanzen.daten.v1') || '{}')['data/users/local/' + d]), doc);
const gains = async page => { const s = await stored(page, 'savings'); return Math.round(s.items.filter(i => i.kind === 'value').reduce((t, i) => t + i.amount, 0) * 100) / 100; };

module.exports = { pad, iso, today, daysAgo, monthKey, de, plan, backup, months, loadBackup, stored, gains };
