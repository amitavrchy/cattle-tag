import { Workbook } from 'exceljs';
import { PDFDocument } from 'pdf-lib';
import { central, parseWhen } from '../../src/modules/tags.service';
import { parseEid, recordGaps, requestDueAt } from '../../src/rules/eid';
import { recordsCsv, recordsPdf, vetCviWorkbook } from '../../src/rules/exports';

describe('EID', () => {
  it.each(['840003123456789', '840 003 123 456 789', 'LA 840 003123456789\r', '840-003-123456789', ' la840003123456789 '])('reads %j', (v) => { expect(parseEid(v)).toMatchObject({ eid: '840003123456789', official: true, class: 'us_official' }); });
  it.each([['84000312345678', /has 14/], ['84000312345678X', /15 digits/], ['', /15 digits/], ['999000000000001', /test/], ['840999999999999', /misread/]])('refuses %j', (v, m) => { const r = parseEid(v); expect(r.eid).toBeNull(); expect(r.message).toMatch(m); });
  it('treats manufacturer codes as official only on tags from before March 11, 2015', () => { expect(parseEid('982000123456789', '2015-03-10').official).toBe(true); expect(parseEid('982000123456789', '2015-03-11').official).toBe(false); });
  it('recognises foreign tags', () => { expect(parseEid('124000123456789')).toMatchObject({ class: 'foreign', official: false }); });
});
it('gives 48 hours from receipt', () => { expect(requestDueAt(new Date('2026-12-24T15:30:00Z')).toISOString()).toBe('2026-12-26T15:30:00.000Z'); });
it('lists gaps', () => { expect(recordGaps({ eid: '840003123456789', premisesId: 'p', breed: 'AN', sex: 'F', dob: '2024-01-01', appliedAt: new Date() })).toEqual([]); expect(recordGaps({ eid: '840003123456789', appliedAt: new Date(), replacesId: '47ABC1234' })).toEqual(['missing_premises', 'missing_breed', 'missing_sex', 'missing_age', 'missing_replacement_reason']); });
it('reads spreadsheet dates in clinic time', () => { expect(parseWhen('5/1/2026')).toBe('2026-05-01T17:00:00.000Z'); expect(central('2026-01-01').toISOString()).toBe('2026-01-01T06:00:00.000Z'); expect(() => parseWhen('2026-02-30')).toThrow(); expect(() => parseWhen('May 1')).toThrow(); });

const row = { eid: '840003123456789', visualId: '=HYPERLINK("x")', appliedAt: new Date('2026-05-01T17:00:00Z'), vet: { name: 'Dr. Núñez', licenseNumber: '1', accreditation: '2' }, premises: null, breed: 'AN', sex: 'F', ageValue: 2, ageUnit: 'Y', dob: '2024-03-09', description: 'Black, bald face', reason: null, replacesId: null, replaceNote: null, createdAt: new Date('2026-05-01T17:05:00Z') };
it('writes the VET-CVI layout with IDs as text', async () => {
  const b = new Workbook(); await b.xlsx.load((await vetCviWorkbook([row, { ...row, dob: null }])) as any); const s = b.worksheets[0];
  expect((s.getRow(1).values as string[]).slice(1)).toEqual(['Backtag', 'Official ID', 'Official ID 2', 'Breed', 'Sex', 'Age', 'Age Unit', 'Description', 'DOB']);
  expect(s.getCell('B2').value).toBe('840003123456789'); expect(s.getCell('I2').value).toBe('03/09/2024'); expect(s.getCell('F2').value).toBeNull(); expect([s.getCell('F3').value, s.getCell('G3').value]).toEqual([2, 'Y']);
});
it('writes safe CSV and paged PDF', async () => { const csv = recordsCsv([row]); expect(csv).toContain(`"'=HYPERLINK(""x"")"`); expect(csv).toContain('"Black, bald face"'); const pdf = await PDFDocument.load(await recordsPdf(Array(95).fill(row), { clinic: 'Plains Vet', title: 'T', generatedAt: new Date() })); expect(pdf.getPageCount()).toBe(3); });
