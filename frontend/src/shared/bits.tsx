import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../kit/api';
import type { Premises, Vet } from '../types';

export const spaced = (eid: string) => (/^\d{15}$/.test(eid) ? `${eid.slice(0, 3)} ${eid.slice(3).replace(/(\d{3})(?=\d)/g, '$1 ')}` : eid);
export function Eid({ eid, official, to }: { eid: string; official: boolean; to?: string }) { const c = `eid${official ? '' : ' off'}`, t = official ? undefined : 'Not an official US number'; return to ? <Link className={c} to={to} title={t}>{spaced(eid)}</Link> : <span className={c} title={t}>{spaced(eid)}</span>; }
export const GAPS: Record<string, string> = { not_official_id: 'Number is not official', missing_premises: 'No premises', missing_breed: 'No breed', missing_sex: 'No sex', missing_age: 'No age or birth date', missing_replacement_reason: 'No reason for the second tag' };
export const SEX = [['M', 'Male'], ['F', 'Female'], ['N', 'Neutered male'], ['S', 'Spayed female'], ['X', 'Not known']] as const;
export const AGE = [['M', 'months'], ['Y', 'years'], ['W', 'weeks'], ['D', 'days']] as const;
export const REASONS = [['interstate', 'Interstate movement'], ['sale', 'Sale'], ['show', 'Show or exhibition'], ['replacement', 'Replacing a lost tag'], ['import', 'Import'], ['herd_record', 'Herd record'], ['other', 'Other']] as const;
export const FIELD: Record<string, string> = { eid: 'EID', vetId: 'Veterinarian', premisesId: 'Premises', appliedAt: 'Tagged', visualId: 'Visual tag', breed: 'Breed', sex: 'Sex', ageValue: 'Age', ageUnit: 'Age unit', dob: 'Birth date', description: 'Description', reason: 'Reason', replacesId: 'Replaces', replaceNote: 'Reason for second tag', latitude: 'Latitude', longitude: 'Longitude', voided: 'Voided' };
/** Vets and premises for pickers. */
export function useClinic() {
  const [c, set] = useState<{ vets: Vet[]; premises: Premises[]; ready: boolean }>({ vets: [], premises: [], ready: false });
  useEffect(() => { let on = true; Promise.all([api.get<Vet[]>('/v1/vets'), api.get<Premises[]>('/v1/premises')]).then(([vets, premises]) => { if (on) set({ vets, premises, ready: true }); }, () => { if (on) set((s) => ({ ...s, ready: true })); }); return () => { on = false; }; }, []);
  return { ...c, addPremises: (p: Premises) => set((s) => ({ ...s, premises: [...s.premises, p] })) };
}
export const premisesName = (p: Premises) => `${p.ownerName}, ${p.name} (${p.code})`;
/** Value for a datetime-local control in the clinic computer's own time zone. */
export const localInput = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
