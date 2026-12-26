import { Workbook } from 'exceljs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { toCsv } from '../platform/csv';

export interface ExportRow { eid: string; visualId: string | null; appliedAt: Date; vet: { name: string; licenseNumber: string | null; accreditation: string | null }; premises: { code: string; name: string; ownerName: string; address: string | null; phone: string | null } | null; breed: string | null; sex: string | null; ageValue: number | null; ageUnit: string | null; dob: string | null; description: string | null; reason: string | null; replacesId: string | null; replaceNote: string | null; createdAt: Date }

const HEAD = ['official_id', 'visual_id', 'applied_at', 'veterinarian', 'license_number', 'accreditation_number', 'premises_id', 'premises_name', 'owner_name', 'premises_address', 'owner_phone', 'breed', 'sex', 'age', 'age_unit', 'date_of_birth', 'description', 'reason', 'replaces_id', 'replacement_reason', 'recorded_at'];
export const recordsCsv = (rows: ExportRow[]) => toCsv(HEAD, rows.map((r) => [r.eid, r.visualId, r.appliedAt, r.vet.name, r.vet.licenseNumber, r.vet.accreditation, r.premises?.code, r.premises?.name, r.premises?.ownerName, r.premises?.address, r.premises?.phone, r.breed, r.sex, r.ageValue, r.ageUnit, r.dob, r.description, r.reason, r.replacesId, r.replaceNote, r.createdAt]));

/**
 * Default layout from the Nebraska Department of Agriculture's VET-CVI import instructions:
 * nine fixed columns on the first sheet, .xlsx only. When a birth date is present age is ignored.
 */
export async function vetCviWorkbook(rows: ExportRow[]): Promise<Buffer> {
  const book = new Workbook(); const sheet = book.addWorksheet('Animals');
  sheet.addRow(['Backtag', 'Official ID', 'Official ID 2', 'Breed', 'Sex', 'Age', 'Age Unit', 'Description', 'DOB']);
  for (const r of rows) {
    const dob = r.dob ? `${r.dob.slice(5, 7)}/${r.dob.slice(8, 10)}/${r.dob.slice(0, 4)}` : null;
    sheet.addRow([null, r.eid, r.replacesId, r.breed, r.sex, dob ? null : r.ageValue, dob ? null : r.ageUnit, r.description, dob]);
  }
  // Text format, or Excel rounds a 15-digit ID and shows it as 8.40003E+14.
  for (const c of [1, 2, 3, 9]) sheet.getColumn(c).numFmt = '@';
  sheet.columns.forEach((c, i) => { c.width = i === 1 || i === 2 ? 20 : 14; });
  return Buffer.from(await book.xlsx.writeBuffer());
}

export async function recordsPdf(rows: ExportRow[], meta: { clinic: string; title: string; generatedAt: Date; note?: string }): Promise<Buffer> {
  const pdf = await PDFDocument.create(); const font = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const latin = (v: string) => { try { font.encodeText(v); return v; } catch { return v.normalize('NFD').replace(/[^\x20-\x7e]/g, ''); } };
  const cols: [string, number, (r: ExportRow) => string][] = [['Official ID', 36, (r) => r.eid], ['Applied', 130, (r) => r.appliedAt.toISOString().slice(0, 10)], ['Veterinarian', 190, (r) => r.vet.name], ['Premises', 300, (r) => r.premises ? `${r.premises.code} ${r.premises.ownerName}` : 'Not recorded'], ['Breed', 455, (r) => r.breed ?? ''], ['Sex', 510, (r) => r.sex ?? ''], ['Age', 540, (r) => r.dob ?? (r.ageValue ? `${r.ageValue} ${r.ageUnit}` : '')]];
  const PER = 40, pages = Math.max(1, Math.ceil(rows.length / PER));
  for (let p = 0; p < pages; p++) {
    const page = pdf.addPage([612, 792]);
    const put = (s: string, x: number, y: number, size = 8, f = font, max = 999) => { let t = latin(s); while (t && f.widthOfTextAtSize(t, size) > max) t = t.slice(0, -1); page.drawText(t, { x, y, size, font: f, color: rgb(0.1, 0.1, 0.1) }); };
    put(meta.title, 36, 748, 15, bold); put(`${meta.clinic}. ${rows.length} record${rows.length === 1 ? '' : 's'}. Generated ${meta.generatedAt.toISOString().slice(0, 16).replace('T', ' ')} UTC`, 36, 732, 9);
    if (meta.note) put(meta.note, 36, 719, 8);
    cols.forEach(([h, x]) => put(h, x, 698, 8, bold)); page.drawLine({ start: { x: 36, y: 693 }, end: { x: 576, y: 693 }, thickness: 0.7 });
    rows.slice(p * PER, (p + 1) * PER).forEach((r, i) => cols.forEach(([, x, get], k) => put(get(r), x, 680 - i * 15.5, 8, font, (cols[k + 1]?.[1] ?? 580) - x - 5)));
    put(`Page ${p + 1} of ${pages}`, 530, 30);
  }
  return Buffer.from(await pdf.save());
}
