// Tests für die Finanz-App. Jeder Test startet mit einem leeren Gerät.
const H = require('./helpers');

test('Erster Start: Erklärung, Sparziel anlegen, keine fremden Server', async ({ newPage, base }) => {
  const page = await newPage();
  const foreign = new Set();
  page.on('request', r => { const u = new URL(r.url()); if (u.protocol.startsWith('http') && u.hostname !== 'localhost') foreign.add(u.hostname); });
  await page.goto(base);
  await page.waitForTimeout(500);
  expect(await page.isVisible('#introCard'), 'Willkommens-Karte fehlt');
  expect(await page.inputValue('#setupName') === 'Mein Sparziel', 'Vorschlag ist nicht „Mein Sparziel“');
  await page.click('#setupForm button[type=submit]');
  await page.waitForTimeout(300);
  expect((await page.textContent('#goalName')) === 'Mein Sparziel', 'Sparziel wurde nicht angelegt');
  expect(!(await page.isVisible('#introCard')), 'Willkommens-Karte bleibt nach dem Anlegen');
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => [...document.fonts].some(f => f.family.replace(/"/g, '') === 'Inter' && f.status === 'loaded')), 'Schrift Inter nicht aus dem Projekt geladen');
  expect(!foreign.size, 'Anfrage an fremde Server: ' + [...foreign].join(', '));
});

test('Sicherung laden und speichern', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({
    savings: { items: [{ id: 's1', date: H.monthKey(6) + '-01', amount: 5000, note: 'Startguthaben', kind: 'start' }] },
    months: H.months(3), cats: { items: [{ id: 'c_tier01', name: 'Haustier' }] }
  }));
  expect((await page.textContent('#goalName')) === 'Testziel', 'Sparziel aus der Sicherung fehlt');
  expect(/5\.000/.test(await page.textContent('#chVal')), 'Gesparter Betrag falsch');
  await page.click('#setBtn');
  await page.click('#dataBox > summary');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#jsonExport')]);
  const out = JSON.parse(require('fs').readFileSync(await dl.path(), 'utf8'));
  expect(out.app === 'einnahmen-ausgaben' && Object.keys(out.months).length === 3, 'Sicherungsdatei unvollständig');
  expect(out.cats && out.cats.items.some(c => c.name === 'Haustier'), 'Eigene Kategorie fehlt in der Sicherung');
});

test('Beträge ausblenden und wieder zeigen', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ savings: { items: [{ id: 's1', date: H.monthKey(6) + '-01', amount: 5000, note: 'Startguthaben', kind: 'start' }] } }));
  await page.click('#hideBtn');
  await page.waitForTimeout(300);
  expect((await page.textContent('#chVal')).indexOf('•••') >= 0, 'Betrag nicht ausgeblendet');
  const axis = await page.$$eval('#chartSvg text.c-ax[text-anchor="end"]', t => t.map(x => x.textContent).join(''));
  expect(!/\d/.test(axis), 'Diagramm-Achse zeigt noch Beträge');
  await page.click('#hideBtn');
  await page.waitForTimeout(900);
  expect(/5\.000/.test(await page.textContent('#chVal')), 'Betrag nicht wieder sichtbar');
});

test('Schnell-Eintrag über das Plus', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({}));
  await page.click('#tbAdd');
  expect(await page.isVisible('#addSheet'), 'Plus öffnet keine Auswahl');
  await page.click('#addExp');
  await page.fill('#quickText', 'Bäcker 3,80');
  await page.click('#quickForm button[type=submit]');
  await page.waitForTimeout(300);
  const m = await H.stored(page, 'ledger/months/' + H.monthKey(0));
  const it = m && m.items.find(i => i.text === 'Bäcker');
  expect(it && it.amount === 3.8 && it.cat === 'essen', 'Ausgabe falsch gespeichert: ' + JSON.stringify(it));
});

test('Kontoauszug als CSV einlesen', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ months: { [H.monthKey(0)]: { items: [] } } }));
  const csv = ['Umsätze Girokonto;;;;', '', 'Buchungstag;Valutadatum;Buchungstext;Verwendungszweck;Beguenstigter/Zahlungspflichtiger;Betrag',
    H.de(H.daysAgo(0)) + ';;Kartenzahlung;REWE SAGT DANKE;REWE MARKT GMBH;-22,40',
    H.de(H.daysAgo(1)) + ';;Lastschrift;Kartenzahlung;ARAL STATION;-54,20',
    H.de(H.daysAgo(1)) + ';;Gutschrift;LOHN;ARBEITGEBER GMBH;1.900,00',
    H.de(H.daysAgo(2)) + ';;Lastschrift;NETFLIX.COM;NETFLIX INTERNATIONAL B.V.;-13,99'].join('\r\n');
  await page.click('#tbAdd');
  await page.click('#addImport');
  await page.setInputFiles('#csvFile', { name: 'umsaetze.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'latin1') });
  await page.waitForTimeout(500);
  const rows = await page.$$eval('#csvNew .scan-row', r => r.length);
  expect(rows === 3, 'Erwartet 3 neue Buchungen, gefunden ' + rows);
  expect(/1 ist schon drin/.test(await page.textContent('#csvSummary')), 'Gehalt nicht als bekannt erkannt');
  await page.click('#csvApply');
  await page.waitForTimeout(300);
  const m = await H.stored(page, 'ledger/months/' + H.daysAgo(1).slice(0, 7));
  expect(m && m.items.some(i => i.text.indexOf('Aral') === 0 && i.cat === 'mobil'), 'Tankstelle nicht als Mobilität übernommen');
});

test('CSV-Text über „Text einfügen“, Empfänger und Auftraggeber getrennt', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ months: { [H.monthKey(0)]: { items: [] } } }));
  const csv = ['"Konto";"Girokonto"', '"Zeitraum";"letzte 30 Tage"', '',
    '"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Betrag (€)"',
    '"' + H.de(H.daysAgo(0)) + '";"' + H.de(H.daysAgo(0)) + '";"Gebucht";"Max Muster";"Bäckerei Korn";"Brötchen";"-4,80"',
    '"' + H.de(H.daysAgo(1)) + '";"' + H.de(H.daysAgo(1)) + '";"Gebucht";"Erika Beispiel";"Max Muster";"Pizza zurück";"25,00"'].join('\n');
  await page.click('#tbAdd');
  await page.click('#addImport');
  await page.click('#pasteBtn');
  await page.fill('#pasteText', csv);
  await page.click('#pasteGo');
  await page.waitForTimeout(400);
  const txt = await page.$$eval('#csvNew .scan-row', r => r.map(x => x.textContent).join(' | '));
  expect((await page.$$eval('#csvNew .scan-row', r => r.length)) === 2, 'Erwartet 2 Buchungen aus dem eingefügten Text: ' + txt);
  expect(/Bäckerei Korn/.test(txt) && /Erika Beispiel/.test(txt) && !/Max Muster/.test(txt), 'Falsche Gegenseite: ' + txt);
});

test('CSV-Varianten: UTF-16, englische Spalten, Uhrzeit, abgelehnte Zahlung', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ months: { [H.monthKey(0)]: { items: [] } } }));
  const d0 = H.daysAgo(0), d1 = H.daysAgo(1);
  const csv = ['Type\tProduct\tStarted Date\tCompleted Date\tDescription\tAmount\tFee\tCurrency\tState\tBalance',
    'CARD_PAYMENT\tCurrent\t' + d0 + ' 09:12:00\t' + d0 + ' 10:15:00\tCafe Sonne\t-3.50\t0.00\tEUR\tCOMPLETED\t96.50',
    'CARD_PAYMENT\tCurrent\t' + d1 + ' 18:00:00\t' + d1 + ' 18:01:00\tKino Lux\t-1,012.40\t0.00\tEUR\tCOMPLETED\t100.00',
    'CARD_PAYMENT\tCurrent\t' + d1 + ' 17:00:00\t\tSchuhladen\t-80.00\t0.00\tEUR\tDECLINED\t100.00'].join('\r\n');
  const buf = Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from(csv, 'utf16le')]);
  await page.click('#tbAdd');
  await page.click('#addImport');
  await page.setInputFiles('#csvFile', { name: 'statement.csv', mimeType: 'text/csv', buffer: buf });
  await page.waitForTimeout(500);
  const txt = await page.$$eval('#csvNew .scan-row', r => r.map(x => x.textContent).join(' | '));
  expect((await page.$$eval('#csvNew .scan-row', r => r.length)) === 2, 'Erwartet 2 Buchungen, abgelehnte nicht: ' + txt);
  expect(/Cafe Sonne/.test(txt) && /3,50/.test(txt) && /1\.012,40/.test(txt) && !/Schuhladen/.test(txt), 'Inhalt falsch: ' + txt);
});

test('CSV mit S/H-Kennzeichen und Spalten zum eigenen Konto', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ months: { [H.monthKey(0)]: { items: [] } } }));
  const csv = ['Bezeichnung Auftragskonto;IBAN Auftragskonto;Bankname Auftragskonto;Buchungstag;Name Zahlungsbeteiligter;Verwendungszweck;Betrag;',
    'Girokonto;DE00123456780000000000;Beispielbank;' + H.de(H.daysAgo(0)) + ';Blumen Rosa;Strauß;19,90;S',
    'Girokonto;DE00123456780000000000;Beispielbank;' + H.de(H.daysAgo(1)) + ';Flohmarkt Verkauf;Regal;40,00;H'].join('\r\n');
  await page.click('#tbAdd');
  await page.click('#addImport');
  await page.setInputFiles('#csvFile', { name: 'umsaetze.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'latin1') });
  await page.waitForTimeout(500);
  const txt = await page.$$eval('#csvNew .scan-row', r => r.map(x => x.textContent).join(' | '));
  expect(/Blumen Rosa/.test(txt) && /Flohmarkt/.test(txt) && !/Beispielbank/.test(txt), 'Falscher Name: ' + txt);
  await page.click('#csvApply');
  await page.waitForTimeout(300);
  const m = await H.stored(page, 'ledger/months/' + H.daysAgo(0).slice(0, 7));
  expect(m && m.items.some(i => i.text.indexOf('Blumen Rosa') === 0 && i.amount === 19.9), 'S-Buchung nicht als Ausgabe übernommen');
  const ex = await page.evaluate(() => JSON.stringify(Object.values(JSON.parse(localStorage.getItem('finanzen.daten.v1')))));
  expect(/Flohmarkt/.test(ex) && !(m.items.some(i => /Flohmarkt/.test(i.text))), 'H-Buchung als Ausgabe statt Einnahme');
});

test('Falsche Datei oder unbekannte Spalten: verständlicher Hinweis', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({}));
  await page.click('#tbAdd');
  await page.click('#addImport');
  await page.setInputFiles('#csvFile', { name: 'auszug.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7 ...') });
  await page.waitForTimeout(400);
  expect(/PDF/.test(await page.textContent('#csvStatus')), 'Kein Hinweis auf PDF');
  await page.setInputFiles('#csvFile', { name: 'x.csv', mimeType: 'text/csv', buffer: Buffer.from('Tag;Wofür;Wieviel\n01.12.2026;Kaffee;3,00\n') });
  await page.waitForTimeout(400);
  expect(/Gefundene Spalten: Tag, Wofür, Wieviel/.test(await page.textContent('#csvStatus')), 'Spalten werden nicht genannt: ' + await page.textContent('#csvStatus'));
  expect(!(await page.$eval('#csvFile', e => e.getAttribute('accept'))), 'Dateiauswahl schränkt Dateitypen ein, iOS graut dann CSV-Dateien aus');
});

test('Doppelte Einträge finden, löschen oder behalten', async ({ newPage, base }) => {
  const page = await newPage();
  const lm = H.monthKey(1);
  const items = [
    { id: 'f1', date: lm + '-01', text: 'Handyvertrag', amount: 20, cat: 'wohnen', src: 'fixed' },
    { id: 'i1', date: lm + '-15', text: 'Telefonica Germany', amount: 20, cat: 'wohnen', src: 'auto', imp: 1 },
    { id: 'm1', date: lm + '-10', text: 'Rewe', amount: 22.4, cat: 'essen', src: 'auto' },
    { id: 'm2', date: lm + '-12', text: 'Rewe Markt GmbH', amount: 22.4, cat: 'essen', src: 'auto', imp: 1 },
    { id: 'b1', date: lm + '-03', text: 'Bäcker', amount: 3.8, cat: 'essen', src: 'auto' },
    { id: 'b2', date: lm + '-04', text: 'Bäcker', amount: 3.8, cat: 'essen', src: 'auto' }];
  await H.loadBackup(page, base, H.backup({ months: { [lm]: { items } } }));
  await page.click('#tb-ausgaben');
  await page.waitForTimeout(300);
  expect(await page.isVisible('#dupCard'), 'Karte für Doppelte fehlt');
  const pairs = () => page.$$eval('#dupList .dup-pair', p => p.map(x => x.textContent));
  let p = await pairs();
  expect(p.length === 2, 'Erwartet 2 Paare (fest/Import und Rewe), gefunden: ' + p.join(' | '));
  expect(!p.some(t => /Bäcker/.test(t)), 'Zwei Bäcker an verschiedenen Tagen sind kein Doppel');
  await page.click('button[aria-label^="Rewe Markt GmbH"]');
  await page.waitForTimeout(300);
  const m = await H.stored(page, 'ledger/months/' + lm);
  expect(!m.items.some(i => i.id === 'm2') && m.items.some(i => i.id === 'm1'), 'Falscher Eintrag gelöscht');
  p = await pairs();
  expect(p.length === 1 && /Handyvertrag/.test(p[0]), 'Nach dem Löschen sollte nur das Paar mit der festen Ausgabe bleiben');
  await page.click('#dupList .dup-keep');
  await page.waitForTimeout(300);
  expect(!(await page.isVisible('#dupCard')), 'Nach „beide behalten“ ist die Karte noch da');
  await page.reload();
  await page.waitForTimeout(700);
  await page.click('#tb-ausgaben');
  await page.waitForTimeout(300);
  expect(!(await page.isVisible('#dupCard')), 'Behaltenes Paar taucht nach dem Neustart wieder auf');
});

test('Import: feste Ausgabe mit anderem Tag und Betrag mit Abweichung kommen nicht doppelt', async ({ newPage, base }) => {
  const page = await newPage();
  const items = [
    { id: 'f1', date: H.daysAgo(12), text: 'Streaming', amount: 13.99, cat: 'freizeit', src: 'fixed' },
    { id: 'm1', date: H.daysAgo(2), text: 'Rewe', amount: 22, cat: 'essen', src: 'auto' }];
  const months = {};
  items.forEach(i => { const k = i.date.slice(0, 7); (months[k] = months[k] || { items: [] }).items.push(i); });
  await H.loadBackup(page, base, H.backup({ months }));
  const csv = ['Buchungstag;Verwendungszweck;Beguenstigter/Zahlungspflichtiger;Betrag',
    H.de(H.daysAgo(4)) + ';Abo;NETFLIX INTERNATIONAL B.V.;-13,99',
    H.de(H.daysAgo(0)) + ';Einkauf;REWE MARKT GMBH;-22,40',
    H.de(H.daysAgo(0)) + ';Tanken;ARAL STATION;-50,00'].join('\r\n');
  await page.click('#tbAdd');
  await page.click('#addImport');
  await page.setInputFiles('#csvFile', { name: 'umsaetze.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'latin1') });
  await page.waitForTimeout(500);
  const sum = await page.textContent('#csvSummary');
  expect(/1 ist schon drin/.test(sum), 'Feste Ausgabe nicht erkannt: ' + sum);
  const rows = await page.$$eval('#csvNew .scan-row', r => r.map(x => ({ t: x.textContent, on: x.querySelector('input').checked })));
  const rewe = rows.find(r => /Rewe/.test(r.t)), aral = rows.find(r => /Aral/.test(r.t));
  expect(rewe && !rewe.on && /vielleicht schon drin/.test(rewe.t), 'Rewe mit 22,40 € sollte als „vielleicht schon drin“ abgewählt sein: ' + JSON.stringify(rows));
  expect(aral && aral.on, 'Neue Buchung sollte angehakt sein');
  await page.click('#csvApply');
  await page.waitForTimeout(300);
  const m = await H.stored(page, 'ledger/months/' + H.daysAgo(0).slice(0, 7));
  expect(m.items.some(i => /Aral/.test(i.text) && i.imp === 1), 'Importierter Eintrag ohne Herkunft');
  expect(m.items.filter(i => /rewe/i.test(i.text)).length === 1, 'Rewe doppelt übernommen');
});

test('Nach dem Abgleich: ältere Einträge nachtragen oder löschen ändert „Noch frei“ nicht', async ({ newPage, base }) => {
  const k = H.monthKey(0), t = H.iso(H.today());
  const num = s => Number(String(s).replace(/[^\d,−-]/g, '').replace('−', '-').replace(',', '.'));
  const page = await newPage();
  const old1 = k + '-01';
  await H.loadBackup(page, base, H.backup({ months: { [k]: { items: [
    { id: 'o1', date: old1, text: 'Rewe', amount: 40, cat: 'essen', src: 'auto' },
    { id: 'o2', date: old1, text: 'Rewe Markt GmbH', amount: 40, cat: 'essen', src: 'auto' }] } } }));
  await page.click('#tb-ausgaben');
  await page.waitForTimeout(300);
  await page.click('#dayCheckBtn');
  await page.fill('#chkBal', '1000');
  await page.waitForTimeout(200);
  await page.click('#chkSave');
  await page.waitForTimeout(300);
  const f0 = num(await page.textContent('#dayFree'));
  // Doppelten vom Monatsanfang löschen: das Geld war schon vor dem Abgleich weg
  await page.click('#dupList button[aria-label^="Rewe Markt GmbH"]');
  await page.waitForTimeout(300);
  expect(num(await page.textContent('#dayFree')) === f0, 'Löschen eines älteren Eintrags verändert „Noch frei“');
  // Neue Ausgabe heute nach dem Abgleich zählt
  await page.click('#tbAdd');
  await page.click('#addExp');
  await page.fill('#quickText', 'Bäcker 3,80');
  await page.click('#quickForm button[type=submit]');
  await page.waitForTimeout(400);
  expect(Math.abs(num(await page.textContent('#dayFree')) - (f0 - 3.8)) < 0.005, 'Neue Ausgabe nach dem Abgleich zählt nicht: ' + await page.textContent('#dayFree'));
  // Nach einem Neustart bleibt es so
  await page.reload();
  await page.waitForTimeout(700);
  await page.click('#tb-ausgaben');
  await page.waitForTimeout(300);
  expect(Math.abs(num(await page.textContent('#dayFree')) - (f0 - 3.8)) < 0.005, 'Nach dem Neustart anders: ' + await page.textContent('#dayFree'));
  expect(/ändert „Noch frei“ nicht mehr/.test(await page.textContent('#chkLast')), 'Hinweis beim Abgleich fehlt');
  expect(t >= old1, 'Datum');
});

test('Nach dem Abgleich: importierte ältere Buchungen zählen nicht doppelt', async ({ newPage, base }) => {
  const lm = H.monthKey(1);
  const now36 = Date.now().toString(36);
  const plan = H.plan({ carryFrom: lm, carryStart: 0, carrySet: lm + '-05', carryAt: new Date(lm + '-05T12:00:00').getTime(),
    carryFrozen: { spent: 40, fixed: 0, extra: 0, dep: 0, taken: 0 } });
  const free = async items => {
    const page = await newPage();
    await H.loadBackup(page, base, H.backup({ plan, months: { [lm]: { items } } }));
    await page.click('#tb-ausgaben');
    await page.waitForTimeout(300);
    return page.textContent('#dayFree');
  };
  const a1 = { id: 'a1', date: lm + '-02', text: 'Rewe', amount: 40, cat: 'essen', src: 'auto' };
  const f0 = await free([a1]);
  expect(await free([a1, { id: now36 + 'abcde', date: lm + '-03', text: 'Tankstelle', amount: 32.95, cat: 'mobil', src: 'auto', imp: 1 }]) === f0, 'Importierte Buchung von vor dem Abgleich zählt doppelt');
  expect(await free([]) === f0, 'Gelöschte Buchung von vor dem Abgleich verändert das Budget');
  expect(await free([a1, { id: now36 + 'abcdf', date: lm + '-05', text: 'Tankstelle', amount: 32.95, cat: 'mobil', src: 'auto', imp: 1 }]) === f0, 'Bankbuchung vom Abgleichtag zählt doppelt');
  expect(await free([a1, { id: now36 + 'abcdg', date: lm + '-05', text: 'Kiosk', amount: 5, cat: 'essen', src: 'auto' }]) !== f0, 'Von Hand am Abgleichtag danach eingetragen zählt nicht');
  expect(await free([a1, { id: now36 + 'abcdh', date: lm + '-20', text: 'Tankstelle', amount: 32.95, cat: 'mobil', src: 'auto', imp: 1 }]) !== f0, 'Buchung nach dem Abgleich zählt nicht');
});

test('Vorgemerkte Buchungen im CSV werden markiert', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ months: { [H.monthKey(0)]: { items: [] } } }));
  const csv = ['Buchungsdatum;Status;Zahlungsempfänger*in;Verwendungszweck;Betrag (€)',
    H.de(H.daysAgo(0)) + ';Vorgemerkt;Kiosk Eck;Karte;-7,50',
    H.de(H.daysAgo(1)) + ';Gebucht;Buchladen;Karte;-12,00'].join('\n');
  await page.click('#tbAdd');
  await page.click('#addImport');
  await page.setInputFiles('#csvFile', { name: 'umsaetze.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf8') });
  await page.waitForTimeout(500);
  const rows = await page.$$eval('#csvNew .scan-row', r => r.map(x => x.textContent));
  expect(rows.some(t => /Kiosk/.test(t) && /vorgemerkt/.test(t)) && rows.some(t => /Buchladen/.test(t) && !/vorgemerkt/.test(t)), 'Markierung falsch: ' + rows.join(' | '));
  expect(/noch nicht abgebucht/.test(await page.textContent('#csvSummary')), 'Hinweis zum Abgleich fehlt');
});

test('Aufgeräumte Oberfläche: Verlauf oben, Ziel-Zeile, Limits, glatte Beträge', async ({ newPage, base }) => {
  const page = await newPage();
  const items = [];
  for (let i = 5; i >= 0; i--) items.push({ id: 'a' + i, date: H.monthKey(i) + '-01', amount: 500, note: 'Dauerauftrag', kind: 'auto' });
  await H.loadBackup(page, base, H.backup({ savings: { items }, months: H.months(2) }));
  const top = sel => page.$eval(sel, e => e.getBoundingClientRect().top);
  expect((await top('#chartCard')) < (await top('#goalCard')), 'Verlauf steht nicht über dem Ziel');
  expect(/%/.test(await page.textContent('#gPct')) && /von 150\.000/.test(await page.textContent('#savedOf')), 'Ziel-Zeile unvollständig');
  expect((await page.$$eval('#savList li.item', l => l.length)) === 3, 'Übersicht zeigt mehr als drei Einträge');
  expect(/^\+500\s€$/.test((await page.textContent('#savList li.item .amt')).trim()), 'Glatter Betrag mit ,00: ' + await page.textContent('#savList li.item .amt'));
  await page.click('#tb-ausgaben');
  await page.waitForTimeout(300);
  expect(!(await page.$('#catBars')), 'Kategorie-Balken unter der Summe sind noch da');
  expect(!(await page.isVisible('#limCard')), 'Leere Limits-Karte wird angezeigt');
  await page.click('#dayCalcBtn');
  expect(await page.isVisible('#dayRows'), 'So wird gerechnet klappt nicht auf');
  await page.click('#dayCheckBtn');
  expect(await page.isVisible('#chkBal') && !(await page.isVisible('#dayRows')), 'Abgleich und Rechnung gleichzeitig offen');
  await page.click('#setBtn');
  await page.click('#limBox > summary');
  await page.fill('#bud-lebensmittel', '300');
  await page.press('#bud-lebensmittel', 'Tab');
  await page.waitForTimeout(200);
  await page.click('#tb-ausgaben');
  await page.waitForTimeout(300);
  expect(await page.isVisible('#limCard'), 'Limits-Karte fehlt, obwohl ein Limit festgelegt ist');
  await page.click('#limToggle');
  await page.waitForTimeout(400);
  expect(await page.isVisible('#bud-lebensmittel'), '„Ändern“ führt nicht zu den Limits in den Einstellungen');
  await page.click('#tb-rueckblick');
  expect(!(await page.$('#rvStand')), '„Dein Stand“ steht noch in der Auswertung');
});

test('Eintrag nach links wischen löscht ihn, Rückgängig holt ihn zurück', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ months: H.months(1) }));
  await page.click('#tb-ausgaben');
  await page.waitForTimeout(300);
  const count = () => page.$$eval('#expList li.item', l => l.length);
  const before = await count();
  const li = await page.$('#expList li.item');
  await li.scrollIntoViewIfNeeded();
  const box = await li.boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const y = box.y + 14, x0 = box.x + box.width * 0.55;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] });
  for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 - i * 25, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(600);
  expect((await count()) === before - 1, 'Wischen hat nicht gelöscht');
  await page.click('#toast button');
  await page.waitForTimeout(300);
  expect((await count()) === before, 'Rückgängig hat den Eintrag nicht zurückgeholt');
});

test('App-Sperre mit Code', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({}));
  await page.click('#setBtn');
  await page.click('#dataBox > summary');
  await page.click('#lockOn');
  const press = async code => { for (const d of code) await page.click('#keypad button[aria-label="' + d + '"]'); await page.waitForTimeout(400); };
  await press('1234');
  await press('1234');
  expect(await page.evaluate(() => !!localStorage.getItem('finanzen.lock')), 'Code nicht gespeichert');
  await page.reload();
  await page.waitForTimeout(700);
  expect(await page.isVisible('#lockScreen'), 'Nach dem Neuladen nicht gesperrt');
  expect((await page.evaluate(() => getComputedStyle(document.querySelector('.app')).visibility)) === 'hidden', 'Inhalt hinter der Sperre sichtbar');
  await press('0000');
  expect(await page.isVisible('#lockScreen'), 'Falscher Code öffnet die App');
  await press('1234');
  expect(!(await page.isVisible('#lockScreen')), 'Richtiger Code öffnet die App nicht');
});

test('Sparrate unterwegs zählt nicht als Verlust', async ({ newPage, base }) => {
  const page = await newPage();
  const items = [
    { id: 's1', date: H.monthKey(2) + '-02', amount: 5000, note: 'Startguthaben Depot', kind: 'start' },
    { id: 's2', date: H.monthKey(2) + '-02', amount: 800, note: 'Startguthaben Tagesgeld', kind: 'start' },
    { id: 'a1', date: H.monthKey(1) + '-05', amount: 560, note: 'Dauerauftrag', kind: 'auto' },
    { id: 'v1', date: H.monthKey(1) + '-20', amount: 230, note: 'Wertentwicklung', kind: 'value' },
    { id: 'a2', date: H.daysAgo(0), amount: 560, note: 'Dauerauftrag', kind: 'auto' }
  ];
  await H.loadBackup(page, base, H.backup({ plan: H.plan({ balances: { depot: 5790, cash: 800, shares: null, date: H.monthKey(1) + '-27' } }), savings: { items } }));
  expect((await H.gains(page)) === 230, 'Ausgangsgewinn stimmt nicht');
  await page.click('#tbAdd'); await page.click('#addDepot');
  expect(await page.isVisible('#saveSheet'), 'Fenster zum Eintragen geht nicht auf');
  await page.fill('#fixDepot', '5.946');
  await page.fill('#fixCash', '800');
  await page.waitForTimeout(200);
  expect(await page.isVisible('#fixTransitBox'), 'Frage nach der Sparrate fehlt');
  await page.click('#fixSubmit');
  await page.waitForTimeout(300);
  expect((await H.gains(page)) === 386, 'Gewinn mit Sparrate unterwegs falsch: ' + (await H.gains(page)));
  expect(!(await page.isVisible('#saveSheet')), 'Fenster bleibt nach dem Speichern offen');
  await page.click('#tbAdd'); await page.click('#addDepot');
  await page.fill('#fixDepot', '6.506');
  await page.fill('#fixCash', '800');
  await page.click('#fixSubmit');
  await page.waitForTimeout(300);
  expect((await H.gains(page)) === 386, 'Nach Ausführung falscher Sprung: ' + (await H.gains(page)));
});

test('Depot: eine Liste mit Wert, Eingezahltem und Gewinn je Topf', async ({ newPage, base }) => {
  const page = await newPage();
  const items = [
    { id: 's1', date: H.monthKey(3) + '-02', amount: 5000, note: 'Startguthaben Depot', kind: 'start' },
    { id: 's2', date: H.monthKey(3) + '-02', amount: 2000, note: 'Startguthaben Tagesgeld', kind: 'start' },
    { id: 'v1', date: H.monthKey(2) + '-20', amount: 400, note: 'Wertentwicklung', kind: 'value' },
    { id: 'v2', date: H.monthKey(1) + '-20', amount: 30, note: 'Zinsen Tagesgeld', kind: 'value' }
  ];
  await H.loadBackup(page, base, H.backup({ months: H.months(3), plan: H.plan({ balances: { depot: 5400, cash: 2030, shares: null, date: H.monthKey(1) + '-27' } }), savings: { items } }));
  await page.click('#tb-depot');
  expect((await page.locator('#tab-depot .tiles, #dpGainTbl').count()) === 0, 'Alte Kästen oder Tabelle noch da');
  const rows = await page.$$eval('#dpPots .bar', b => b.map(e => e.textContent.replace(/\s+/g, ' ')));
  expect(rows.length === 2, 'Zwei Töpfe erwartet: ' + rows.length);
  expect(/Depot/.test(rows[0]) && /5\.400/.test(rows[0]) && /eingezahlt 5\.000/.test(rows[0]) && /Gewinn \+400/.test(rows[0]), 'Depot-Zeile falsch: ' + rows[0]);
  expect(/Tagesgeld/.test(rows[1]) && /eingezahlt 2\.000/.test(rows[1]) && /Zinsen \+30/.test(rows[1]), 'Tagesgeld-Zeile falsch: ' + rows[1]);
  const line = (await page.textContent('#dpSum')).replace(/\s+/g, ' ');
  expect(/Zusammen ?7\.430/.test(line) && /Gewinn \+430/.test(line) && /12 Monate \+430/.test(line) && /Stand vom/.test(line), 'Summenzeile falsch: ' + line);
  expect(await page.isVisible('#dpSum .dp-up'), 'Gewinn nicht grün markiert');
});

test('Depot ohne Positionen, alte Positionen bleiben in der Sicherung', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ months: H.months(2), depot: { items: [{ id: 'p1', name: 'Welt-ETF', qty: 10, buy: 90, price: 100, priceDate: H.daysAgo(3) }] } }));
  await page.click('#tb-depot');
  expect((await page.locator('#posList, #posForm, #posAddBox').count()) === 0, 'Positionen noch da');
  const cards = await page.$$eval('#tab-depot .card h2', e => e.map(x => x.textContent));
  expect(cards.length === 2 && !cards.some(t => /Position/.test(t)), 'Falsche Karten: ' + cards.join(', '));
  const kept = await page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('finanzen.daten.v1'))));
  expect(/Welt-ETF/.test(kept), 'Alte Positionen wurden gelöscht');
});

test('Eigene Kategorie anlegen, umbenennen, löschen und zurückholen', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ months: { [H.monthKey(0)]: { items: [{ id: 'h1', date: H.monthKey(0) + '-01', text: 'Futterhaus', amount: 22, cat: 'c_tier01', src: 'manual' }] } },
    cats: { items: [{ id: 'c_tier01', name: 'Haustier' }] } }));
  await page.click('#setBtn');
  await page.click('#catBox > summary');
  await page.fill('#catName', 'Geschenke Familie');
  await page.click('#catSubmit');
  await page.click('#catList button[aria-label="Geschenke Familie umbenennen"]');
  await page.fill('#catName', 'Familie');
  await page.click('#catSubmit');
  await page.waitForTimeout(200);
  expect((await page.$$eval('#catList .t', t => t.map(x => x.textContent))).join() === 'Haustier,Familie', 'Kategorienliste falsch');
  await page.click('#catList button[aria-label="Haustier löschen"]');
  await page.waitForTimeout(300);
  const cat1 = (await H.stored(page, 'ledger/months/' + H.monthKey(0))).items[0].cat;
  await page.click('#toast button');
  await page.waitForTimeout(300);
  const cat2 = (await H.stored(page, 'ledger/months/' + H.monthKey(0))).items[0].cat;
  expect(cat1 === 'sonstiges' && cat2 === 'c_tier01', 'Löschen/Rückgängig falsch: ' + cat1 + ' → ' + cat2);
});

test('Abo-Radar findet wiederkehrende Ausgaben', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ months: H.months(4) }));
  await page.click('#tb-rueckblick'); await page.click('#anaSeg [data-v="tipps"]');
  await page.waitForTimeout(300);
  const names = await page.$$eval('#aboList .t', t => t.map(x => x.textContent));
  expect(names.indexOf('Netflix') >= 0, 'Netflix nicht erkannt');
  expect(names.indexOf('Rewe') < 0, 'Supermarkt fälschlich als Abo erkannt');
  await page.click('#aboList li:has-text("Netflix") button:has-text("Als feste Ausgabe")');
  await page.waitForTimeout(300);
  expect(((await H.stored(page, 'fixed')) || { items: [] }).items.some(f => f.text === 'Netflix'), 'Nicht als feste Ausgabe übernommen');
});

test('Monatsabschluss in drei Schritten', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({
    plan: H.plan({ lastExport: null, balances: { depot: 4000, cash: 2500, shares: null, date: H.daysAgo(40) } }),
    savings: { items: [{ id: 's1', date: H.daysAgo(60), amount: 6500, note: 'Startguthaben', kind: 'start' }] }
  }));
  await page.click('#tb-rueckblick');
  await page.click('#abOpenRv');
  await page.fill('#abDepot', '4.050');
  await page.fill('#abCash', '2.500');
  await page.click('#abSave1');
  await page.waitForTimeout(300);
  if (await page.isVisible('#abErr1')) { await page.click('#abSave1'); await page.waitForTimeout(300); }
  expect(await page.isVisible('#abDone1'), 'Schritt 1 nicht erledigt');
  await page.fill('#abBal', '900');
  await page.click('#abSave2');
  await page.waitForTimeout(300);
  expect(await page.isVisible('#abDone2'), 'Schritt 2 nicht erledigt');
  await Promise.all([page.waitForEvent('download'), page.click('#abSave3')]);
  await page.waitForTimeout(400);
  expect(await page.isVisible('#abDone3') && await page.isVisible('#abFinish'), 'Schritt 3 oder Fertig-Knopf fehlt');
});

test('Suche findet Einträge über alle Monate', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ months: H.months(3) }));
  await page.click('#tb-ausgaben');
  await page.fill('#expSearch', 'rewe');
  await page.waitForTimeout(300);
  expect(/9 Einträge/.test(await page.textContent('#spendMeta')), 'Suche nach Rewe: ' + (await page.textContent('#spendMeta')));
  await page.fill('#expSearch', '13,99');
  await page.waitForTimeout(200);
  expect(/3 Einträge/.test(await page.textContent('#spendMeta')), 'Suche nach Betrag falsch');
});

test('Screenshot aus der Banking-App auslesen', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({}));
  // Erfundener Screenshot, gezeichnet im Browser
  const shotPage = await newPage({ viewport: { width: 393, height: 600 }, deviceScaleFactor: 3, isMobile: false, hasTouch: false });
  const rows = [['Heute', [['REWE Markt GmbH', '-23,40 €'], ['Netflix.com', '-13,99 €']]], ['Gestern', [['Aral Tankstelle', '-54,20 €'], ['Max Mustermann', '+50,00 €']]],
    [H.de(H.daysAgo(4)), [['dm-drogerie markt', '-8,95 €']]]];
  await shotPage.setContent('<body style="margin:0;font-family:Helvetica,Arial;background:#fff;color:#111">' + rows.map(([d, r]) =>
    '<div style="background:#f2f2f2;padding:8px 16px;font-size:14px;color:#666">' + d + '</div>' + r.map(x =>
      '<div style="display:flex;justify-content:space-between;padding:12px 16px;border-bottom:1px solid #eee;font-size:17px"><span>' + x[0] + '</span><b>' + x[1] + '</b></div>').join('')).join('') + '</body>');
  const png = await shotPage.screenshot();
  await page.click('#tbAdd');
  await page.click('#addImport');
  await page.setInputFiles('#shotFile', { name: 'screenshot.png', mimeType: 'image/png', buffer: png });
  await page.waitForTimeout(250);
  expect(await page.isVisible('#csvSkel') && /bp-run/.test(await page.$eval('#shotBtn', e => e.className)), 'Beim Auslesen fehlen Platzhalter oder Fortschritt');
  await page.waitForSelector('#csvOut:not([hidden])', { timeout: 120000 });
  const got = await page.$$eval('#csvNew .scan-row', r => r.map(x => x.querySelector('.t').textContent + '|' + x.querySelector('.amt').textContent.replace(/\s/g, '')));
  for (const exp of ['REWE Markt GmbH|−23,40€', 'Aral Tankstelle|−54,20€', 'Max Mustermann|+50€', 'dm-drogerie markt|−8,95€']) {
    expect(got.indexOf(exp) >= 0, 'Nicht erkannt: ' + exp + ' (erkannt: ' + got.join(', ') + ')');
  }
  await page.waitForTimeout(500);
  expect(!(await page.isVisible('#csvSkel')), 'Platzhalter bleiben nach dem Auslesen stehen');
});

test('Größere Schrift bleibt erhalten und passt auf den Bildschirm', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({}));
  await page.click('#setBtn');
  await page.click('#viewBox > summary');
  await page.click('label[for="tsXL"]');
  await page.reload();
  await page.waitForTimeout(600);
  expect((await page.evaluate(() => document.documentElement.getAttribute('data-textsize'))) === 'xl', 'Schriftgröße nicht gespeichert');
  expect(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), 'Seite wird seitlich zu breit');
});

test('Sparziel umbenennen, leeres Feld ergibt „Mein Sparziel“', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ plan: H.plan({ goalName: 'Urlaub' }) }));
  expect((await page.textContent('#goalName')) === 'Urlaub', 'Name aus der Sicherung fehlt');
  await page.click('#setBtn');
  await page.click('#planBox > summary');
  await page.fill('#planName', 'Notgroschen');
  await page.dispatchEvent('#planName', 'change');
  await page.waitForTimeout(300);
  expect((await page.textContent('#goalName')) === 'Notgroschen', 'Umbenennen klappt nicht');
  await page.fill('#planName', '');
  await page.dispatchEvent('#planName', 'change');
  await page.waitForTimeout(300);
  expect((await page.textContent('#goalName')) === 'Mein Sparziel', 'Leeres Feld holt den alten Namen zurück');
  expect((await H.stored(page, 'plan')).goalName === 'Mein Sparziel', 'Neuer Name nicht gespeichert');
});

test('Einzahlen über die Schnellaktion', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ savings: { items: [{ id: 's1', date: H.monthKey(2) + '-01', amount: 1000, note: 'Startguthaben', kind: 'start' }] } }));
  await page.click('#tbAdd'); await page.click('#addIn');
  expect(await page.isVisible('#savAmount'), 'Betragsfeld nicht sichtbar');
  await page.fill('#savAmount', '250');
  await page.click('#savSubmit');
  await page.waitForTimeout(300);
  expect(!(await page.isVisible('#saveSheet')), 'Fenster bleibt offen');
  const sav = await H.stored(page, 'savings');
  expect(sav.items.some(i => i.kind === 'in' && i.amount === 250), 'Einzahlung nicht gespeichert');
  await page.waitForTimeout(1200);
  expect(/1\.250/.test(await page.textContent('#chVal')), 'Einzahlung nicht im Stand: ' + (await page.textContent('#chVal')));
  expect(await page.isVisible('#tbAdd'), 'Plus in der Leiste fehlt');
  await page.click('#tbAdd'); await page.click('#addOut');
  expect(await page.isChecked('#kOut'), 'Abheben öffnet nicht die Abhebung');
  await page.click('#sheetBg', { position: { x: 20, y: 20 } });
  expect(!(await page.isVisible('#saveSheet')), 'Tipp daneben schließt das Fenster nicht');
});

test('Titel pro Bereich und kleine Leiste beim Scrollen', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ months: H.months(3) }));
  expect(await page.isVisible('#goalName') && !(await page.isVisible('#tabTitle')), 'Auf der Startseite fehlt der Name des Sparziels');
  await page.click('#tb-ausgaben');
  expect((await page.textContent('#tabTitle')) === 'Ausgaben' && !(await page.isVisible('#goalName')), 'Titel unter Ausgaben falsch');
  expect(!(await page.isVisible('#miniBar.on')), 'Kleine Leiste schon oben sichtbar');
  await page.evaluate(() => window.scrollTo(0, 600));
  await page.waitForTimeout(300);
  expect(await page.isVisible('#miniBar.on') && (await page.textContent('#miniTitle')) === 'Ausgaben', 'Kleine Leiste erscheint nicht beim Scrollen');
  await page.click('#setBtn');
  expect((await page.textContent('#tabTitle')) === 'Einstellungen' && await page.isVisible('#hdrBack'), 'Einstellungen ohne Titel oder Zurück');
  await page.click('#hdrBack');
  expect((await page.textContent('#tabTitle')) === 'Ausgaben', 'Zurück führt nicht zum letzten Bereich');
});

test('Ausgaben-Ring zeigt Kategorien und Vergleich zum Vormonat', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ months: H.months(2) }));
  await page.click('#tb-ausgaben');
  const segs = await page.$$eval('#donut .d-seg', e => e.length);
  const leg = await page.$$eval('#srLegend li .n', e => e.map(x => x.textContent));
  expect(segs === leg.length && leg.length >= 1, 'Ring und Legende passen nicht zusammen');
  expect(leg.indexOf('Lebensmittel') >= 0, 'Lebensmittel fehlt in der Legende: ' + leg.join(', '));
  expect(await page.isVisible('#expList .item .ic'), 'Buchungen ohne Symbol');
});

test('Verlauf: Zeitraum wechseln und mit dem Finger Werte ablesen', async ({ newPage, base }) => {
  const page = await newPage();
  const items = [{ id: 's1', date: H.monthKey(8) + '-01', amount: 3000, note: 'Startguthaben', kind: 'start' }];
  for (let i = 7; i >= 0; i--) items.push({ id: 'a' + i, date: H.monthKey(i) + '-01', amount: 500, note: 'Dauerauftrag', kind: 'auto' });
  await H.loadBackup(page, base, H.backup({ savings: { items } }));
  await page.click('#chRange button[data-r="all"]');
  expect(/7\.000/.test(await page.textContent('#chVal')), 'Aktueller Stand fehlt über dem Verlauf');
  const svg = await page.$('#chartSvg svg');
  await svg.scrollIntoViewIfNeeded();
  const r = await svg.boundingBox();
  await page.mouse.move(r.x + 6, r.y + r.height / 2);
  await page.mouse.down();
  const early = await page.textContent('#chVal');
  await page.mouse.up();
  expect(/3\.[05]00/.test(early), 'Am Anfang sollte der alte Stand stehen, steht: ' + early);
  expect(/Eingezahlt 7\.000/.test(await page.textContent('#chDet')), 'Eingezahlt fehlt: ' + (await page.textContent('#chDet')));
  // Auf einen Eintrag zeigen: die Buchung steht hinter dem Datum
  const xs = await page.$$eval('#chartSvg path.h-line', p => p[0].getAttribute('d'));
  expect(xs.split('L').length > 10, 'Stufen fehlen im Verlauf');
  await page.click('#chRange button[data-r="goal"]');
  expect(await page.isVisible('#chLegend') && !(await page.isVisible('#chHead')), 'Ansicht bis zum Ziel fehlt');
  await page.reload();
  await page.waitForTimeout(600);
  expect((await page.getAttribute('#chRange button[data-r="goal"]', 'aria-pressed')) === 'true', 'Zeitraum wird nicht gemerkt');
});

test('Fenster rutscht über die Tastatur', async ({ newPage, base }) => {
  const page = await newPage();
  // Tastatur nachstellen: der sichtbare Bereich wird unten um 336 Pixel kleiner
  await page.addInitScript(() => {
    const vv = new EventTarget();
    vv.height = window.innerHeight; vv.offsetTop = 0; vv.width = window.innerWidth;
    Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
    window.__keyboard = h => { vv.height = window.innerHeight - h; vv.dispatchEvent(new Event('resize')); };
  });
  await H.loadBackup(page, base, H.backup({}));
  const vh = await page.evaluate(() => window.innerHeight);
  for (const btn of ['#addIn', '#addDepot', '#addExp']) {
    await page.click('#tbAdd');
    await page.click(btn);
    const field = btn === '#addIn' ? '#savAmount' : btn === '#addDepot' ? '#fixCash' : '#quickText';
    await page.focus(field);
    await page.evaluate(() => window.__keyboard(336));
    await page.waitForTimeout(250);
    const r = await page.$eval(field, e => { const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom }; });
    expect(r.bottom <= vh - 336 && r.top >= 0, btn + ': Eingabefeld liegt hinter der Tastatur (' + Math.round(r.top) + '–' + Math.round(r.bottom) + ', sichtbar bis ' + (vh - 336) + ')');
    await page.evaluate(() => window.__keyboard(0));
    await page.waitForTimeout(150);
    await page.click('#sheetBg', { position: { x: 20, y: 20 } });
  }
});

test('Buchung antippen und bearbeiten', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ months: { [H.monthKey(0)]: { items: [{ id: 'e1', date: H.daysAgo(0), text: 'Bäcker', amount: 3.8, cat: 'essen', src: 'auto' }] } } }));
  await page.click('#tb-ausgaben');
  await page.click('#expList li.item[data-id="e1"] .t');
  expect(await page.isVisible('#editSheet'), 'Bearbeiten-Fenster geht nicht auf');
  expect((await page.inputValue('#edAmount')) === '3,80', 'Betrag nicht vorausgefüllt');
  await page.fill('#edText', 'Bäckerei Müller');
  await page.fill('#edAmount', '4,20');
  await page.selectOption('#edCat', 'lebensmittel');
  await page.click('#editForm button[type=submit]');
  await page.waitForTimeout(300);
  const it = (await H.stored(page, 'ledger/months/' + H.monthKey(0))).items[0];
  expect(it.text === 'Bäckerei Müller' && it.amount === 4.2 && it.cat === 'lebensmittel', 'Änderung nicht gespeichert: ' + JSON.stringify(it));
  expect(!(await page.isVisible('#editSheet')), 'Fenster bleibt offen');
  // in den Vormonat verschieben
  await page.click('#expList li.item[data-id="e1"] .t');
  await page.fill('#edDate', H.monthKey(1) + '-15');
  await page.click('#editForm button[type=submit]');
  await page.waitForTimeout(300);
  const prev = await H.stored(page, 'ledger/months/' + H.monthKey(1));
  const cur = await H.stored(page, 'ledger/months/' + H.monthKey(0));
  expect(prev && prev.items.some(i => i.id === 'e1') && !(cur && cur.items.some(i => i.id === 'e1')), 'Buchung nicht in den Vormonat verschoben');
});

test('Rückblick: Monatsbalken und Erklärung hinter dem i', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ months: H.months(4) }));
  await page.click('#tb-rueckblick');
  await page.click('#anaSeg [data-v="monat"]');
  expect(!(await page.isVisible('#rvSummary')), 'Langer Text ist nicht versteckt');
  await page.click('#tab-rueckblick .info-btn');
  expect(await page.isVisible('#rvSummary'), 'Erklärung geht nicht auf');
  expect(!(await page.isVisible('#mBars')), 'Monatsbalken gehören zur Ansicht Jahr');
  await page.click('#anaSeg [data-v="jahr"]');
  const n = await page.$$eval('#mBars .mb', b => b.length);
  expect(n >= 4, 'Zu wenige Monatsbalken: ' + n);
  const first = await page.evaluate(() => document.querySelector('#mBars .mb').title.split(':')[0]);
  await page.click('#mBars .mb >> nth=0');
  await page.waitForTimeout(200);
  expect(await page.isVisible('#rvTitle'), 'Tipp auf Balken springt nicht zur Monatsansicht');
  expect((await page.textContent('#rvTitle')).includes(first.split(' ')[0]), 'Tipp auf Balken wechselt den Monat nicht: ' + first);
});

test('Startseite: Etappe und Serie als Kacheln', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ savings: { items: [{ id: 's1', date: H.monthKey(3) + '-01', amount: 3000, note: 'Startguthaben', kind: 'start' }] } }));
  expect(await page.isVisible('#msTile') && !(await page.isVisible('#msCard')), 'Kachel fehlt oder Karte schon offen');
  expect(/5\.000/.test(await page.textContent('#msTileV')), 'Nächste Etappe falsch: ' + (await page.textContent('#msTileV')));
  await page.click('#msTile');
  expect(await page.isVisible('#msCard'), 'Karte klappt nicht auf');
  await page.click('#msTile');
  expect(!(await page.isVisible('#msCard')), 'Karte klappt nicht zu');
});

test('Hell oder dunkel selbst wählen', async ({ newPage, base }) => {
  const page = await newPage({ colorScheme: 'light' });
  await H.loadBackup(page, base, H.backup({}));
  await page.click('#setBtn');
  await page.click('#viewBox > summary');
  await page.click('label[for="thDark"]');
  await page.reload();
  await page.waitForTimeout(500);
  expect((await page.evaluate(() => document.documentElement.getAttribute('data-theme'))) === 'dark', 'Dunkel wird nicht gemerkt');
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg === 'rgb(11, 18, 32)', 'Hintergrund nicht dunkel: ' + bg);
});

test('Mit Face ID entsperren', async ({ newPage, base }) => {
  const page = await newPage();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await H.loadBackup(page, base, H.backup({}));
  await page.click('#setBtn');
  await page.click('#dataBox > summary');
  await page.click('#lockOn');
  const press = async code => { for (const d of code) await page.click('#keypad button[aria-label="' + d + '"]'); await page.waitForTimeout(400); };
  await press('1234'); await press('1234');
  await page.waitForTimeout(300);
  expect(await page.isVisible('#bioRow'), 'Schalter für Face ID fehlt');
  await page.click('#bioOn');
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => !!localStorage.getItem('finanzen.bio')), 'Face ID nicht eingerichtet');
  await page.reload();
  await page.waitForTimeout(1500);
  expect(!(await page.isVisible('#lockScreen')), 'Face ID entsperrt nicht von selbst');
  // Gesicht passt nicht: Sperre bleibt, Code geht weiter
  await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false });
  await page.reload();
  await page.waitForTimeout(1500);
  expect(await page.isVisible('#lockScreen') && await page.isVisible('#lockBio'), 'Ohne Face ID muss die Sperre bleiben');
  await press('1234');
  expect(!(await page.isVisible('#lockScreen')), 'Code funktioniert nicht mehr');
});

test('Face ID direkt einschalten, Code kommt zuerst', async ({ newPage, base }) => {
  const page = await newPage();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await H.loadBackup(page, base, H.backup({}));
  await page.click('#setBtn');
  await page.click('#dataBox > summary');
  await page.waitForTimeout(300);
  expect(await page.isVisible('#bioRow'), 'Face-ID-Schalter muss auch ohne Sperre zu sehen sein');
  await page.click('#bioOn');
  expect(await page.isVisible('#lockScreen'), 'Erst muss ein Code festgelegt werden');
  const press = async code => { for (const d of code) await page.click('#keypad button[aria-label="' + d + '"]'); await page.waitForTimeout(400); };
  await press('2580'); await press('2580');
  await page.click('#toast button');
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => !!localStorage.getItem('finanzen.lock') && !!localStorage.getItem('finanzen.bio')), 'Code und Face ID nicht beide an');
  expect(await page.isChecked('#bioOn'), 'Schalter steht nicht auf an');
});

test('Tab-Leiste schwebt durchscheinend', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({}));
  const st = await page.evaluate(() => { const c = getComputedStyle(document.querySelector('.tabbar')); return { r: parseFloat(c.borderTopLeftRadius), bg: c.backgroundColor, bottom: document.querySelector('.tabbar').getBoundingClientRect().bottom, h: innerHeight }; });
  expect(st.r >= 20, 'Leiste nicht abgerundet');
  expect(/rgba?\(.*,\s*0\.\d+\)|color\(.*\/\s*0\.\d+\)/.test(st.bg), 'Leiste nicht durchscheinend: ' + st.bg);
  expect(st.bottom < st.h - 4, 'Leiste klebt am Rand');
  await page.click('#tb-depot');
  await page.waitForTimeout(600);
  const pill = await page.locator('.tb-in > .gpill').boundingBox(), tab = await page.locator('#tb-depot').boundingBox();
  expect(Math.abs(pill.x - tab.x) < 1.5 && Math.abs(pill.width - tab.width) < 1.5, 'Aktiver Reiter ohne Markierung');
});

test('Ausgaben-Kalender zeigt Tage und Buchungen', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ months: H.months(3) }));
  await page.click('#tb-ausgaben');
  expect(await page.isVisible('#calCard'), 'Kalender fehlt');
  const months = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const now = H.today();
  expect((await page.textContent('#calTitle')).includes(months[now.getMonth()]), 'Falscher Monat im Kalender');
  const day1 = page.locator('#calGrid .cd:not(.pad)').first();
  expect(/\bl4\b/.test(await day1.getAttribute('class')), 'Tag mit den meisten Ausgaben nicht kräftig gefärbt');
  await day1.click();
  expect(await page.isVisible('#calDay'), 'Tagesliste fehlt');
  expect((await page.locator('#calDayList li.item').count()) === 3, 'Am 1. müssen drei Buchungen stehen');
  await page.locator('#calDayList li.item').first().click();
  expect(await page.isVisible('#editSheet'), 'Buchung aus dem Kalender lässt sich nicht öffnen');
  await page.click('#editClose');
  await page.click('#calPrev');
  expect((await page.textContent('#calTitle')).includes(months[(now.getMonth() + 11) % 12]), 'Monat davor klappt nicht');
});

test('Kategorie antippen zeigt den Verlauf', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ months: H.months(4) }));
  await page.click('#tb-ausgaben');
  await page.click('#srLegend li[data-cat="lebensmittel"]');
  expect(await page.isVisible('#catSheet'), 'Kategorie-Fenster geht nicht auf');
  expect((await page.locator('#catBarsHist .cb').count()) === 12, 'Es müssen 12 Monate sein');
  // Schnitt aus den drei abgeschlossenen Monaten: 127, 130 und 133 €
  expect(/130/.test(await page.textContent('#catHAvg')), 'Schnitt falsch: ' + (await page.textContent('#catHAvg')));
  expect((await page.locator('#catItems li.item').count()) > 0, 'Letzte Buchungen fehlen');
  await page.click('#catClose');
  expect(!(await page.isVisible('#catSheet')), 'Fenster schließt nicht');
  // Rückblick: Pfeil gegenüber dem Vormonat, Tipp öffnet ebenfalls den Verlauf
  await page.click('#tb-rueckblick');
  expect((await page.locator('#rvCats .chg').count()) > 0, 'Vergleich mit dem Vormonat fehlt');
  await page.click('#rvCats li[data-cat="lebensmittel"]');
  expect(await page.isVisible('#catSheet'), 'Rückblick-Kategorie öffnet keinen Verlauf');
});

test('Spar-Eintrag antippen und ändern, keine Kreuze in den Listen', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ months: H.months(2), savings: { items: [{ id: 's1', date: H.monthKey(2) + '-01', amount: 1000, note: 'Startguthaben', kind: 'start' }, { id: 'v1', date: H.monthKey(1) + '-20', amount: -40, kind: 'value' }] } }));
  const xs = await page.evaluate(() => [...document.querySelectorAll('#savList .iconbtn, #expList .iconbtn')].map(b => b.getBoundingClientRect().width));
  expect(xs.length > 0 && xs.every(w => w <= 1), 'Kreuze sind noch sichtbar');
  await page.click('#savList li[data-id="v1"]');
  expect(await page.isVisible('#editSheet') && !(await page.isVisible('#edCat')), 'Bearbeiten-Fenster für Spar-Einträge fehlt');
  await page.fill('#edAmount', '55');
  await page.click('#editForm button[type=submit]');
  await page.waitForTimeout(300);
  const sav = await H.stored(page, 'savings');
  expect(sav.items.find(i => i.id === 'v1').amount === -55, 'Verlust muss negativ bleiben');
  await page.click('#savList li[data-id="s1"]');
  await page.click('#edDelete');
  await page.waitForTimeout(300);
  expect(!(await H.stored(page, 'savings')).items.some(i => i.id === 's1'), 'Löschen aus dem Fenster klappt nicht');
});

test('Nichts ragt über den Rand, Beträge brechen nicht um', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ months: H.months(4), plan: H.plan({ balances: { depot: 6900, cash: 1500, shares: null, date: H.monthKey(1) + '-27' } }) }));
  for (const tab of ['ziel', 'ausgaben', 'rueckblick', 'jahr', 'depot', 'tipps']) {
    if (tab === 'tipps') await page.click('#tb-rueckblick');
    if (tab === 'jahr' || tab === 'tipps') await page.click('#anaSeg [data-v="' + tab + '"]');
    else await page.click('#tb-' + tab);
    await page.waitForTimeout(200);
    const bad = await page.evaluate(() => [...document.querySelectorAll('.tab:not([hidden]) .card, .tab:not([hidden]) .tbl-wrap, .tab:not([hidden]) .stats > div')]
      .filter(e => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map(e => e.id || e.className));
    expect(!bad.length, tab + ': zu breit: ' + bad.join(', '));
  }
  await page.click('#tb-rueckblick'); await page.click('#anaSeg [data-v="tipps"]');
  const wrapped = await page.evaluate(() => [...document.querySelectorAll('.abo-item .amt .num')].filter(e => e.getClientRects().length > 1).length);
  expect(!wrapped, 'Abo-Beträge brechen um');
  expect((await page.locator('#tipList details.tip').count()) > 0, 'Tipps nicht zum Aufklappen');
});

test('Jahresansicht ohne doppelte Tabelle und nicht zu breit', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ months: H.months(4, (k, i) => [{ id: 'm' + i, date: k + '-03', text: 'Miete', amount: 650, cat: 'wohnen', src: 'auto' }, { id: 't' + i, date: k + '-06', text: 'Aral', amount: 48, cat: 'mobil', src: 'auto' }]) }));
  await page.click('#tb-rueckblick');
  await page.click('#anaSeg [data-v="jahr"]');
  expect((await page.locator('#cmpCard, #cmpTable').count()) === 0, 'Tabelle „Monate im Vergleich“ ist noch da');
  expect(/Wohnen/.test(await page.textContent('#yrCats')), 'Größte Ausgaben fehlen');
  const w = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(w[0] <= w[1] + 1, 'Seite zu breit: ' + w.join(' > '));
  await page.click('#setBtn');
  expect(/eigene/.test(await page.textContent('#catSum')), 'Zusammenfassung der Kategorien in den Einstellungen überschrieben');
});

test('Vier Reiter, Plus in der Mitte, Auswertung mit Monat, Jahr und Tipps', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ months: H.months(3), savings: { items: [{ id: 's1', date: H.monthKey(2) + '-01', amount: 1000, note: 'Startguthaben', kind: 'start' }] } }));
  expect((await page.locator('.tabbar [role="tab"]').count()) === 4, 'Es sollen vier Reiter sein');
  const add = await page.locator('#tbAdd').boundingBox(), bar = await page.locator('.tabbar').boundingBox();
  expect(Math.abs(add.x + add.width / 2 - (bar.x + bar.width / 2)) < 3, 'Plus sitzt nicht in der Mitte');
  await page.click('#tbAdd');
  await page.click('#addIn');
  expect(await page.isVisible('#saveSheet') && await page.isChecked('#kIn'), 'Einzahlen aus dem Plus klappt nicht');
  await page.click('#saveClose');
  await page.click('#tb-rueckblick');
  expect((await page.textContent('#tabTitle')) === 'Auswertung', 'Titel falsch');
  await page.click('#anaSeg [data-v="tipps"]');
  expect(await page.isVisible('#tab-tipps') && (await page.getAttribute('#tb-rueckblick', 'aria-selected')) === 'true', 'Tipps gehören zur Auswertung');
  await page.click('#anaSeg [data-v="jahr"]');
  expect(await page.isVisible('#yrCard') && !(await page.isVisible('#rvTitle')), 'Ansicht Jahr zeigt das Falsche');
  await page.reload();
  await page.waitForTimeout(500);
  await page.click('#tb-rueckblick');
  expect((await page.getAttribute('#anaSeg [data-v="jahr"]', 'aria-pressed')) === 'true', 'Ansicht wird nicht gemerkt');
});

test('Plus in der Leiste ist farbig und rund', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({}));
  const st = await page.evaluate(() => { const c = getComputedStyle(document.querySelector('#tbAdd')); return { bg: c.backgroundColor, r: c.borderTopLeftRadius }; });
  expect(st.bg !== 'rgba(0, 0, 0, 0)' && st.r === '50%', 'Plus sieht nicht wie ein runder Knopf aus: ' + JSON.stringify(st));
});

test('Übersicht ohne doppelte Eintragen-Knöpfe', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({}));
  expect(!(await page.$('#quickActs')), 'Die vier Knöpfe stehen noch auf der Übersicht');
  expect(await page.isVisible('#tbAdd'), 'Plus fehlt');
});

test('Ausführlich eintragen und Übernehmen über das Plus', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({}));
  await page.click('#tb-ausgaben');
  expect(!(await page.isVisible('#expBox')) && !(await page.isVisible('#csvCard')), 'Die beiden Zeilen stehen noch unter Ausgaben');
  await page.click('#tb-ziel');
  await page.click('#tbAdd');
  await page.click('#addFull');
  await page.waitForTimeout(200);
  expect(await page.isVisible('#expForm') && (await page.getAttribute('#tb-ausgaben', 'aria-selected')) === 'true', 'Ausführlich eintragen öffnet nicht');
  await page.click('#expBox > summary');
  await page.waitForTimeout(200);
  expect(!(await page.isVisible('#expBox')), 'Zugeklappt bleibt die Karte stehen');
  await page.click('#tbAdd');
  await page.click('#addImport');
  expect(await page.isVisible('#csvHint'), 'Übernehmen öffnet nicht');
});

test('Apple-Pay-Datei aus dem Kurzbefehl übernehmen', async ({ newPage, base }) => {
  const page = await newPage();
  const d0 = H.daysAgo(0), d1 = H.daysAgo(1), d2 = H.daysAgo(2);
  const mk = d1.slice(0, 7);
  // Eine Zahlung ist schon eingetragen und darf nicht doppelt kommen
  await H.loadBackup(page, base, H.backup({ months: { [mk]: { items: [{ id: 'x1', date: d1, text: 'Aral', amount: 54.2, cat: 'mobil', src: 'manual' }] } } }));
  const months = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'];
  const long = Number(d2.slice(8)) + '. ' + months[Number(d2.slice(5, 7)) - 1] + ' ' + d2.slice(0, 4);
  const txt = [H.de(d0) + ';REWE Markt;23,40 €', H.de(d1) + ';ARAL Station;54,20 €', long + ';Bäckerei Schmidt;3,80 €', ''].join('\n');
  await page.click('#tbAdd');
  await page.click('#addImport');
  expect(await page.isVisible('#walletHelp'), 'Anleitung für den Kurzbefehl fehlt');
  await page.setInputFiles('#csvFile', { name: 'ApplePay.txt', mimeType: 'text/plain', buffer: Buffer.from(txt, 'utf8') });
  await page.waitForTimeout(500);
  expect(/Apple-Pay-Datei mit 3 Zahlungen/.test(await page.textContent('#csvStatus')), 'Datei nicht als Apple-Pay-Datei erkannt: ' + (await page.textContent('#csvStatus')));
  const rows = await page.$$eval('#csvNew .scan-row', r => r.length);
  expect(rows === 2, 'Erwartet 2 neue Zahlungen, gefunden ' + rows);
  await page.click('#csvApply');
  await page.waitForTimeout(300);
  const all = [];
  for (const k of new Set([d0, d1, d2].map(d => d.slice(0, 7)))) { const m = await H.stored(page, 'ledger/months/' + k); if (m) all.push(...m.items); }
  const rewe = all.find(i => /rewe/i.test(i.text));
  expect(rewe && rewe.amount === 23.4 && rewe.date === d0 && rewe.cat === 'lebensmittel', 'Rewe falsch übernommen: ' + JSON.stringify(rewe));
  expect(all.some(i => /b.ckerei/i.test(i.text) && i.date === d2 && i.amount === 3.8), 'Langes Datum nicht erkannt');
  expect(all.filter(i => /aral/i.test(i.text)).length === 1, 'Aral doppelt übernommen');
  // Dieselbe Datei noch einmal: nichts Neues
  await page.click('#tbAdd');
  await page.click('#addImport');
  await page.setInputFiles('#csvFile', { name: 'ApplePay.txt', mimeType: 'text/plain', buffer: Buffer.from(txt, 'utf8') });
  await page.waitForTimeout(500);
  expect((await page.$$eval('#csvNew .scan-row', r => r.length)) === 0, 'Beim zweiten Laden kommen Zahlungen doppelt');
});

test('Verlauf wie in einer Depot-App', async ({ newPage, base }) => {
  const page = await newPage();
  const items = [{ id: 's1', date: H.monthKey(5) + '-01', amount: 4000, note: 'Startguthaben', kind: 'start' },
    { id: 'v1', date: H.monthKey(2) + '-15', amount: -300, kind: 'value' },
    { id: 'v2', date: H.monthKey(4) + '-15', amount: 900, kind: 'value' }];
  await H.loadBackup(page, base, H.backup({ savings: { items } }));
  await page.click('#chRange button[data-r="all"]');
  expect((await page.locator('#chRange button').count()) === 6, 'Es sollen sechs Zeiträume sein');
  expect(/4\.600/.test(await page.textContent('#chVal')), 'Stand falsch: ' + (await page.textContent('#chVal')));
  expect(/▲\s\+600\s€\s\(\+15\s%\)/.test(await page.textContent('#chSub')), 'Veränderung falsch: ' + (await page.textContent('#chSub')));
  expect(await page.$eval('#chartSvg svg', s => s.classList.contains('up')), 'Linie bei Gewinn nicht grün');
  expect(!(await page.$('#chartSvg .h-grid')), 'Raster soll weg sein');
  // Zeitraum mit Verlust: rote Linie
  await page.click('#chRange button[data-r="3"]');
  await page.waitForTimeout(200);
  const v3 = await page.textContent('#chSub');
  expect(/▼\s−300/.test(v3), 'Zeitraum 3 Monate rechnet falsch: ' + v3);
  expect(await page.$eval('#chartSvg svg', s => s.classList.contains('down')), 'Linie bei Verlust nicht rot');
  await page.evaluate(() => localStorage.setItem('finanzen.chartRange', '1'));
  // Finger auf den Anfang: Wert und Datum oben, Linie rechts davon grau
  await page.click('#chRange button[data-r="all"]');
  const svg = await page.$('#chartSvg svg');
  await svg.scrollIntoViewIfNeeded();
  const r = await svg.boundingBox();
  await page.mouse.move(r.x + r.width * 0.3, r.y + r.height / 2);
  await page.mouse.down();
  expect(/4\.[5-9]\d\d/.test(await page.textContent('#chVal')) && /geschätzt/.test(await page.textContent('#chSub')), 'Wert beim Ablesen falsch: ' + (await page.textContent('#chVal')) + ' / ' + (await page.textContent('#chSub')));
  // Strich folgt dem Finger stufenlos, auch zwischen zwei Tagen
  await page.mouse.move(r.x + r.width * 0.3 + 3, r.y + r.height / 2);
  await page.waitForTimeout(50);
  const lx = await page.$eval('#hLine', e => Number(e.getAttribute('x1')));
  expect(Math.abs(lx - (r.width * 0.3 + 3)) < 1.5, 'Strich hängt hinter dem Finger: ' + lx + ' statt ' + (r.width * 0.3 + 3));
  expect(await page.$eval('#chartSvg .h-mute', e => getComputedStyle(e).visibility === 'visible'), 'Graue Linie fehlt beim Ablesen');
  const top2 = (await svg.boundingBox()).y;
  expect(Math.abs(top2 - r.y) < 1, 'Diagramm springt beim Ablesen');
  const clip = await page.$eval('#hClipR', e => Number(e.getAttribute('width')));
  expect(clip < r.width * 0.5, 'Linie rechts vom Finger nicht ausgegraut');
  await page.mouse.up();
  await page.mouse.move(r.x + r.width / 2, r.y - 40);
  await page.waitForTimeout(50);
  expect(await page.$eval('#chartSvg .h-mute', e => getComputedStyle(e).visibility === 'hidden'), 'Graue Linie liegt ohne Finger unter der farbigen');
});

test('Verlauf: Betrag oben passt immer zum Punkt auf der Linie', async ({ newPage, base }) => {
  const page = await newPage();
  const items = [{ id: 's1', date: H.monthKey(3) + '-01', amount: 2000, note: 'Startguthaben', kind: 'start' },
    { id: 'a1', date: H.monthKey(2) + '-01', amount: 500, kind: 'auto' },
    { id: 'v1', date: H.monthKey(2) + '-20', amount: 240, kind: 'value' },
    { id: 'a2', date: H.monthKey(1) + '-01', amount: 500, kind: 'auto' },
    { id: 'v2', date: H.monthKey(1) + '-25', amount: -120, kind: 'value' }];
  await H.loadBackup(page, base, H.backup({ savings: { items } }));
  await page.click('#chRange button[data-r="all"]');
  const svg = await page.$('#chartSvg svg');
  await svg.scrollIntoViewIfNeeded();
  const r = await svg.boundingBox();
  const pairs = [];
  await page.mouse.move(r.x + 3, r.y + r.height / 2);
  await page.mouse.down();
  for (let x = 3; x < r.width - 3; x += 2) {
    await page.mouse.move(r.x + x, r.y + r.height / 2);
    await page.evaluate(() => new Promise(res => requestAnimationFrame(() => res())));
    const v = Number((await page.textContent('#chVal')).replace(/[^\d,]/g, '').replace(',', '.'));
    const cy = await page.$eval('#hDot', e => Number(e.getAttribute('cy')));
    pairs.push([x, v, cy]);
  }
  await page.mouse.up();
  // Alle Punkte liegen auf einer Geraden v = a + b * cy, sonst passt der Betrag nicht zum Punkt
  const lo = pairs.reduce((m, p) => (p[1] < m[1] ? p : m)), hi = pairs.reduce((m, p) => (p[1] > m[1] ? p : m));
  const b = (hi[1] - lo[1]) / (hi[2] - lo[2]);
  const bad = pairs.filter(p => Math.abs(lo[1] + b * (p[2] - lo[2]) - p[1]) > 2);
  expect(hi[1] > lo[1] && !bad.length, 'Betrag passt nicht zum Punkt bei x = ' + bad.slice(0, 3).map(p => p[0] + ' (' + p[1] + ')').join(', '));
});

test('Bewegung: Markierung gleitet zum gewählten Knopf', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ months: H.months(3) }));
  const at = (box, sel) => page.evaluate(([b, s]) => {
    const p = document.querySelector(b + ' > .gpill').getBoundingClientRect(), t = document.querySelector(s).getBoundingClientRect();
    return Math.abs(p.left - t.left) < 1.5 && Math.abs(p.width - t.width) < 1.5 && getComputedStyle(document.querySelector(b + ' > .gpill')).opacity > 0.9;
  }, [box, sel]);
  await page.waitForTimeout(500);
  expect(await at('.tb-in', '#tb-ziel'), 'Markierung startet nicht auf Übersicht');
  await page.click('#tb-rueckblick');
  await page.waitForTimeout(90);
  expect(!(await at('.tb-in', '#tb-rueckblick')), 'Markierung springt statt zu gleiten');
  await page.waitForTimeout(600);
  expect(await at('.tb-in', '#tb-rueckblick'), 'Markierung kommt nicht an');
  await page.click('#anaSeg [data-v="tipps"]');
  await page.waitForTimeout(600);
  expect(await at('#anaSeg', '#anaSeg [data-v="tipps"]') && await at('.tb-in', '#tb-rueckblick'), 'Markierung in der Auswertung falsch');
  await page.click('#setBtn');
  await page.waitForTimeout(400);
  expect((await page.$eval('.tb-in > .gpill', e => getComputedStyle(e).opacity)) === '0', 'Markierung bleibt in den Einstellungen stehen');
  await page.click('#tbAdd'); await page.click('#addOut');
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => {
    const seg = document.querySelector('#saveSheet .seg'), p = seg.querySelector('.gpill').getBoundingClientRect(), t = seg.querySelector('input:checked + label').getBoundingClientRect();
    return Math.abs(p.left - t.left) < 1.5 && Math.abs(p.top - t.top) < 1.5;
  }), 'Markierung im Fenster falsch');
});

test('Alles löschen geht nur mit Gedrückthalten', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ months: H.months(2) }));
  await page.click('#setBtn');
  await page.evaluate(() => { document.querySelector('#dataBox').open = true; });
  await page.click('#resetBtn');
  await page.locator('#resetYes').scrollIntoViewIfNeeded();
  await page.click('#resetYes');
  await page.waitForTimeout(1400);
  expect(!!(await H.stored(page, 'plan')), 'Kurzer Tipp löscht schon alles');
  const b = await page.locator('#resetYes').boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down(); await page.waitForTimeout(600); await page.mouse.up();
  await page.waitForTimeout(900);
  expect(!!(await H.stored(page, 'plan')), 'Zu kurz gehalten löscht trotzdem');
  await page.mouse.down(); await page.waitForTimeout(1300); await page.mouse.up();
  await page.waitForTimeout(400);
  expect(!(await H.stored(page, 'plan')), 'Gedrückt halten löscht nicht');
});

test('Halten zum Bestätigen: Bedienungshilfen lösen zweimal aus', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ months: H.months(2) }));
  await page.click('#setBtn');
  await page.evaluate(() => { document.querySelector('#dataBox').open = true; });
  await page.click('#resetBtn');
  await page.evaluate(() => document.querySelector('#resetYes').click());
  expect(/Nochmal/.test(await page.textContent('#resetYes')) && !!(await H.stored(page, 'plan')), 'Erste Auslösung falsch');
  await page.evaluate(() => document.querySelector('#resetYes').click());
  await page.waitForTimeout(300);
  expect(!(await H.stored(page, 'plan')), 'Zweite Auslösung löscht nicht');
});

test('Lupe klappt zum Suchfeld auf und wieder zu', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ months: H.months(3) }));
  await page.click('#tb-ausgaben');
  const w = () => page.$eval('.search', e => e.getBoundingClientRect().width);
  expect((await w()) < 50 && await page.isVisible('#periodChips'), 'Suche startet nicht als Lupe');
  await page.click('#expSearch');
  await page.waitForTimeout(500);
  const row = await page.$eval('#searchRow', e => e.getBoundingClientRect().width);
  expect(Math.abs((await w()) - row) < 2, 'Suchfeld klappt nicht auf volle Breite auf');
  await page.fill('#expSearch', 'rewe');
  await page.evaluate(() => document.activeElement.blur());
  await page.waitForTimeout(500);
  expect(Math.abs((await w()) - row) < 2, 'Suche klappt zu, obwohl etwas drinsteht');
  await page.click('#searchClear');
  await page.waitForTimeout(100);
  await page.click('#searchClear');
  await page.waitForTimeout(500);
  expect((await w()) < 50 && await page.isVisible('#periodChips .chip'), 'Suche klappt nicht wieder zu');
});

test('Sicherung speichern: Knopf zeigt Fortschritt, dann Haken', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ months: H.months(2) }));
  await page.click('#setBtn');
  await page.evaluate(() => { document.querySelector('#dataBox').open = true; navigator.canShare = () => true; navigator.share = () => new Promise((ok, no) => { window.shareOk = ok; window.shareNo = no; }); });
  const cls = () => page.$eval('#jsonExport', e => e.className);
  await page.click('#jsonExport');
  await page.waitForTimeout(700);
  expect(/bp-run/.test(await cls()), 'Kein Fortschritt');
  await page.evaluate(() => window.shareOk());
  await page.waitForTimeout(300);
  expect(/bp-done/.test(await cls()), 'Kein Haken');
  await page.waitForTimeout(1700);
  expect(!/bp-/.test(await cls()) && (await page.textContent('#jsonExport')) === 'Sicherung speichern', 'Knopf kommt nicht zurück');
  await page.click('#jsonExport');
  await page.waitForTimeout(100);
  await page.evaluate(() => window.shareNo(new DOMException('x', 'AbortError')));
  await page.waitForTimeout(700);
  expect(!/bp-done/.test(await cls()), 'Haken trotz Abbruch');
});

test('Wischen: Zeile neigt sich mit dem Tempo und löscht', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({ months: H.months(2) }));
  await page.click('#tb-ausgaben');
  const n = await page.locator('#expList li.item').count();
  const r = await page.evaluate(async () => {
    const li = document.querySelector('#expList li.item'), t = li.querySelector('.t');
    li.scrollIntoView({ block: 'center' });
    const b = li.getBoundingClientRect(), y = b.top + 10;
    const ev = (type, x) => { const o = new Touch({ identifier: 1, target: t, clientX: x, clientY: y }); t.dispatchEvent(new TouchEvent(type, { bubbles: true, touches: type === 'touchend' ? [] : [o], changedTouches: [o] })); };
    ev('touchstart', 320);
    for (let x = 310; x >= 150; x -= 16) { ev('touchmove', x); await new Promise(f => setTimeout(f, 16)); }
    const fast = li.style.transform;
    await new Promise(f => setTimeout(f, 700));
    const still = li.style.transform;
    ev('touchend', 150);
    return { fast, still };
  });
  const deg = s => Math.abs(parseFloat((/rotate\(([-\d.]+)/.exec(s) || [0, 0])[1]));
  expect(deg(r.fast) > 0.8 && deg(r.still) < 0.2, 'Neigung falsch: ' + JSON.stringify(r));
  await page.waitForTimeout(500);
  expect((await page.locator('#expList li.item').count()) === n - 1, 'Wischen löscht nicht mehr');
});

test('Plus-Fenster wächst aus dem Knopf und räumt hinter sich auf', async ({ newPage, base }) => {
  const page = await newPage();
  await H.loadBackup(page, base, H.backup({}));
  await page.click('#tbAdd');
  const o = await page.evaluate(() => { const s = document.querySelector('#addSheet'), b = document.querySelector('#tbAdd').getBoundingClientRect(); return [parseFloat(s.style.getPropertyValue('--ox')) + s.offsetLeft, b.left + b.width / 2]; });
  expect(Math.abs(o[0] - o[1]) < 2, 'Ursprung liegt nicht auf dem Plus: ' + o.join(' / '));
  await page.click('#addClose');
  await page.waitForTimeout(500);
  expect((await page.locator('.sheet-ghost').count()) === 0 && !(await page.isVisible('#addSheet')), 'Reste vom Fenster bleiben stehen');
});
