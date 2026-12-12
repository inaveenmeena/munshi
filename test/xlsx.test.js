import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, workbook } from '../web/src/xlsx.js';

test('xlsx: crc32 matches the standard check value', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('xlsx: a two-sheet workbook is a valid zip with one XML file per sheet', () => {
  const bytes = workbook([
    { name: 'Saransh', rows: [['Kya', 'Rakam'], ['Bikri', 1250.5]] },
    { name: 'Udhaar/khata', rows: [['Naam', 'Baaki'], ['Ramesh <&>', 450]] },
  ]);
  const file = join(mkdtempSync(join(tmpdir(), 'xlsx-')), 'b.xlsx');
  writeFileSync(file, bytes);
  const list = execFileSync('unzip', ['-l', file]).toString();
  for (const f of ['[Content_Types].xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml']) assert.ok(list.includes(f), f);
  execFileSync('unzip', ['-tq', file]); // throws on a bad CRC or header
  const sheet2 = execFileSync('unzip', ['-p', file, 'xl/worksheets/sheet2.xml']).toString();
  assert.ok(sheet2.includes('Ramesh &lt;&amp;&gt;'), 'text is escaped');
  assert.ok(sheet2.includes('<v>450</v>'), 'numbers stay numbers');
  assert.ok(execFileSync('unzip', ['-p', file, 'xl/workbook.xml']).toString().includes('name="Udhaar khata"'), 'bad sheet-name characters removed');
});
