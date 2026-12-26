// The Excel export: workbook content and file structure. Run: node --test tests/unit/*.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { makeXlsx, excelDate, sheetName } from '../../js/core/xlsx.js';
import { buildReport, receiptPaths } from '../../js/core/report.js';
import { makeFarm, emptyData } from '../../js/core/farm.js';

/** List the files inside a stored (uncompressed) ZIP and check each CRC. */
function unzip(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset), out = {};
  let p = 0;
  while (dv.getUint32(p, true) === 0x04034b50) {
    const crc = dv.getUint32(p + 14, true), size = dv.getUint32(p + 18, true), nlen = dv.getUint16(p + 26, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 30, p + 30 + nlen));
    const data = bytes.subarray(p + 30 + nlen, p + 30 + nlen + size);
    assert.equal(zlib.crc32(data), crc, `CRC of ${name}`);
    out[name] = new TextDecoder().decode(data);
    p += 30 + nlen + size;
  }
  return out;
}

const farm = makeFarm({ ...emptyData(),
  chicken_batches: [{ id: 'b1', batch_code: 'W1-12-2026', bought_on: '2026-12-01', qty: 100, price_each: 900, created_by: 'u', created_at: '2026-12-01T09:00:00Z' }],
  chicken_sales: [{ id: 's1', batch_id: 'b1', sold_on: '2026-12-05', qty: 10, price_each: 5000, buyer: 'Mama & Sons <Kawo>', receipt_path: '2026-12/r.jpg', created_by: 'u', created_at: '2026-12-05T09:00:00Z' },
                  { id: 's2', batch_id: 'b1', sold_on: '2026-11-20', qty: 1, price_each: 1, created_by: 'u', created_at: '2026-11-20T09:00:00Z' }],
  goat_records: [{ id: 'g1', record_type: 'starting_count', record_on: '2026-11-01', qty: 5, created_by: 'u', created_at: '2026-11-01T09:00:00Z' }],
});
const people = { u: { id: 'u', full_name: 'Bashir' } };
const range = { from: '2026-12-01', to: '2026-12-31' };

test('report: summary first, one sheet per kind, change history last; only the date range', () => {
  const sheets = buildReport({ farm, people, log: [], range, links: { '2026-12/r.jpg': 'https://x.test/r?token=1&a=2' }, meta: { at: '2026-12-16T10:00:00Z', by: 'Aminu' } });
  assert.deepEqual(sheets.map((s) => s.name), ['Summary', 'Bought chicks', 'Sold chickens', 'Chickens died', 'Feed bought', 'Other spending', 'Goats', 'Sheep', 'Change history']);
  const sales = sheets[2];
  assert.equal(sales.rows.length, 2, 'header + the one December sale');
  assert.equal(sales.rows[1][0].v, excelDate('2026-12-05'));
  assert.equal(sales.rows[1].find((c) => c && typeof c === 'object' && c.link).link, 'https://x.test/r?token=1&a=2');
  assert.deepEqual(receiptPaths(farm, range), ['2026-12/r.jpg']);
  const goats = sheets[6];
  assert.equal(goats.rows.length, 1, 'November goat count is outside the range');
});

test('xlsx: valid parts, escaped text, hyperlink relationship, safe sheet names', () => {
  const sheets = buildReport({ farm, people, log: [], range, links: { '2026-12/r.jpg': 'https://x.test/r?token=1&a=2' }, meta: { at: '2026-12-16T10:00:00Z', by: 'Aminu' } });
  const files = unzip(makeXlsx(sheets));
  for (const part of ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/styles.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet9.xml']) assert.ok(files[part], part);
  assert.match(files['xl/worksheets/sheet3.xml'], /Mama &amp; Sons &lt;Kawo&gt;/);
  assert.match(files['xl/worksheets/_rels/sheet3.xml.rels'], /Target="https:\/\/x\.test\/r\?token=1&amp;a=2" TargetMode="External"/);
  assert.equal(sheetName('a/b:c*d?e[f]g\\h-very-long-name-over-31-chars'), 'a b c d e f g h-very-long-name-');
  assert.equal(excelDate('1900-03-01'), 61);
});
