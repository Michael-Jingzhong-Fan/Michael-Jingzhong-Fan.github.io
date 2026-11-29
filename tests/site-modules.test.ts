import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateSheet, parseCsv, exportCsv } from '../lib/spreadsheet';
import { newBlock, blankSite, siteSchema } from '../lib/site-builder';
import { toCanvas, fromCanvas } from '../lib/visual-adapter';
test('spreadsheets calculate references, arithmetic and aggregates with bounded failure modes', () => {
  const cells = [
    ['2', '3', '=A1+B1*2'],
    ['4', '5', '=SUM(A1:B2)'],
    ['=AVERAGE(A1:B2)', '=MAX(A1:B2)', '=COUNT(A1:B2)'],
  ];
  assert.deepEqual(calculateSheet(cells), [
    ['2', '3', '8'],
    ['4', '5', '14'],
    ['3.5', '5', '4'],
  ]);
  assert.deepEqual(
    calculateSheet([['=B1', '=A1', '=1/0', '=Z99', '=fetch("https://evil.test")']])[0],
    ['#CYCLE!', '#CYCLE!', '#DIV/0!', '#REF!', '#ERROR!'],
  );
});
test('CSV handles quoting, Unicode and embedded newlines, exports calculated results without formula injection', () => {
  assert.deepEqual(parseCsv('Name,Text\r\n"A, B","A ""quote""\n🌹"\r\n'), [
    ['Name', 'Text'],
    ['A, B', 'A "quote"\n🌹'],
  ]);
  const exported = exportCsv(['Name', 'Value'], [['@IMPORTXML("https://example.test")', '=2+3']]);
  assert.match(exported, /'@IMPORTXML/);
  assert.match(exported, /"5"/);
  assert.throws(() => parseCsv('"unclosed'));
});
test('visual canvas round trips a nested document without coupling storage to Puck', () => {
  const layout = newBlock('layout');
  layout.children = [
    { ...newBlock('hero'), title: 'A real page' },
    newBlock('spreadsheet'),
    newBlock('navigation'),
  ];
  assert.deepEqual(fromCanvas(toCanvas([layout])), [layout]);
  const site = blankSite('canvas', 'Canvas');
  site.pages[0].blocks = [layout];
  assert.equal(siteSchema.safeParse(site).success, true);
});

test('collaboration patches keep stable region identities and do not replace unrelated fields', async () => {
  const { draftEdits } = await import('../lib/collaboration');
  const before = blankSite('shared', 'Shared'),
    after = structuredClone(before);
  after.pages[0].blocks[0].text = 'An independent edit';
  const edits = draftEdits(before, after);
  assert.equal(edits.length, 1);
  assert.deepEqual(edits[0].path, ['pages', 0, 'blocks', 0, 'text']);
  assert.ok(edits[0].guards.some((g) => g.path.join('.') === 'pages.0.id' && g.value === 'home'));
  assert.ok(edits[0].guards.some((g) => g.mode === 'length'));
});
