// Kurzer Rauchtest für die Trainings-App: Sie startet ohne Fehler.
// Ausführlichere Tests für das Training können hier ergänzt werden.
test('Trainings-App startet ohne Fehler', async ({ newPage, base }) => {
  const page = await newPage();
  await page.goto(base + 'training/');
  await page.waitForTimeout(800);
  expect((await page.title()).length > 0, 'Trainings-App hat keinen Titel');
});
