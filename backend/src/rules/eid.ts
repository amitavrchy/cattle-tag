export type EidClass = 'us_official' | 'foreign' | 'manufacturer' | 'test' | 'invalid';
export interface EidResult { eid: string | null; class: EidClass; official: boolean; message: string }

/** 9 CFR 86.1: from this date only 840 (or a US territory code) counts as an official AIN on new tags. */
const AIN_840_ONLY = '2015-03-11';
/** ISO 11784 stores the 12-digit animal number in 38 bits, so nothing above this can be a real transponder. */
const MAX_NATIONAL_ID = 274_877_906_943;

/** Accepts what readers and people actually send: "LA 840 003 123 456 789", "840-003123456789", "840003123456789\r". */
export function parseEid(raw: string, appliedOn = '9999-12-31'): EidResult {
  const text = String(raw ?? '').trim().toUpperCase().replace(/^(LA|LR|EID|TAG)[\s:]*/, '');
  const compact = text.replace(/[\s.\-_]/g, '');
  const digits = compact.startsWith('USA') ? compact.slice(3).padStart(15, '?') : compact;
  if (compact.startsWith('USA')) return { eid: null, class: 'manufacturer', official: false, message: 'USA-prefix numbers are not official on tags applied since March 11, 2015' };
  if (!/^\d{15}$/.test(digits)) return { eid: null, class: 'invalid', official: false, message: /^\d+$/.test(digits) ? `EID must be 15 digits, this has ${digits.length}` : 'EID must be 15 digits' };
  const prefix = Number(digits.slice(0, 3));
  if (Number(digits.slice(3)) > MAX_NATIONAL_ID) return { eid: null, class: 'invalid', official: false, message: 'No transponder can hold this number. Check for a misread digit.' };
  if (prefix === 999) return { eid: null, class: 'test', official: false, message: '999 is a test code, not a real tag' };
  if (prefix === 840) return { eid: digits, class: 'us_official', official: true, message: 'Official US identification number' };
  if (prefix >= 900) {
    const old = appliedOn < AIN_840_ONLY;
    return { eid: digits, class: 'manufacturer', official: old, message: old ? 'Manufacturer-coded tag, official because it was applied before March 11, 2015' : 'Manufacturer-coded tag. Not official ID for tags applied since March 11, 2015' };
  }
  return { eid: digits, class: 'foreign', official: false, message: 'Issued outside the US. Keep it in place and check import rules before adding a US tag.' };
}

export const RESPONSE_HOURS = 48, RETENTION_YEARS = 5;
export const requestDueAt = (receivedAt: Date) => new Date(receivedAt.getTime() + RESPONSE_HOURS * 3_600_000);

export interface TagFields { eid: string; vetId: string; premisesId?: string | null; appliedAt: string; visualId?: string | null; breed?: string | null; sex?: string | null; ageValue?: number | null; ageUnit?: string | null; dob?: string | null; description?: string | null; reason?: string | null; replacesId?: string | null; replaceNote?: string | null; latitude?: number | null; longitude?: number | null }

/** Gaps that would slow down a trace. They never block saving at the chute. */
export function recordGaps(r: { eid: string; premisesId?: string | null; breed?: string | null; sex?: string | null; ageValue?: number | null; dob?: string | null; replacesId?: string | null; replaceNote?: string | null; appliedAt: Date | string }) {
  const gaps: string[] = [];
  if (!parseEid(r.eid, new Date(r.appliedAt).toISOString().slice(0, 10)).official) gaps.push('not_official_id');
  if (!r.premisesId) gaps.push('missing_premises');
  if (!r.breed) gaps.push('missing_breed');
  if (!r.sex) gaps.push('missing_sex');
  if (r.ageValue == null && !r.dob) gaps.push('missing_age');
  // 9 CFR 86.4(c): adding a second official tag must record the reason and both numbers.
  if (r.replacesId && !r.replaceNote) gaps.push('missing_replacement_reason');
  return gaps;
}
