import { Field, Input, Select } from '../kit/ui';
import { AGE, premisesName, REASONS, SEX } from '../shared/bits';
import type { Premises, Tag, Vet } from '../types';

export interface Form { eid: string; vetId: string; premisesId: string; appliedAt: string; visualId: string; breed: string; sex: string; ageValue: string; ageUnit: string; dob: string; description: string; reason: string; replacesId: string; replaceNote: string }
export const BLANK: Form = { eid: '', vetId: '', premisesId: '', appliedAt: '', visualId: '', breed: '', sex: '', ageValue: '', ageUnit: 'M', dob: '', description: '', reason: '', replacesId: '', replaceNote: '' };
export const BREEDS = ['Angus', 'Red Angus', 'Hereford', 'Charolais', 'Simmental', 'Gelbvieh', 'Limousin', 'Shorthorn', 'Brahman', 'Holstein', 'Jersey', 'Crossbred'];
/** Empty boxes become null, so clearing a value really clears it. The hidden location is passed through untouched. */
export const toFields = (f: Form, old?: Tag) => ({ eid: f.eid.trim(), ...(f.vetId ? { vetId: f.vetId } : {}), premisesId: f.premisesId || null, appliedAt: new Date(f.appliedAt).toISOString(), visualId: f.visualId.trim() || null, breed: f.breed.trim() || null, sex: f.sex || null, ageValue: f.ageValue ? Number(f.ageValue) : null, ageUnit: f.ageValue ? f.ageUnit : null, dob: f.dob || null, description: f.description.trim() || null, reason: f.reason || null, replacesId: f.replacesId.trim() || null, replaceNote: f.replaceNote.trim() || null, ...(old ? { latitude: old.latitude, longitude: old.longitude } : {}) });
export function check(f: Form): Partial<Record<keyof Form, string>> {
  return { appliedAt: f.appliedAt ? undefined : 'Choose when the tag went in', vetId: f.vetId ? undefined : 'Choose the veterinarian', ageValue: f.ageValue && !/^[1-9]\d{0,2}$/.test(f.ageValue) ? 'Whole number, 1 to 600' : undefined, replaceNote: f.replacesId.trim() && !f.replaceNote.trim() ? 'Say why the animal got a second tag' : undefined };
}
interface P { f: Form; set: (k: keyof Form, v: string) => void; errors: Partial<Record<keyof Form, string>>; vets: Vet[]; premises: Premises[]; lockVet?: boolean }
export function Common({ f, set, errors, vets, premises, lockVet }: P) {
  return <><div className="cols"><Field label="Veterinarian" error={errors.vetId}><Select value={f.vetId} placeholder="Choose" disabled={lockVet} onChange={(v) => set('vetId', v)} options={vets.map((v) => [v.id, v.name] as const)} /></Field><Field label="Premises"><Select value={f.premisesId} placeholder="Not set" onChange={(v) => set('premisesId', v)} options={premises.map((p) => [p.id, premisesName(p)] as const)} /></Field></div>
    <div className="cols"><Field label="Breed"><Input list="breeds" maxLength={40} value={f.breed} onChange={(v) => set('breed', v)} /></Field><Field label="Sex"><Select value={f.sex} placeholder="Not set" onChange={(v) => set('sex', v)} options={SEX} /></Field></div><datalist id="breeds">{BREEDS.map((b) => <option key={b} value={b} />)}</datalist>
    <div className="cols"><Field label="Age" error={errors.ageValue}><Input inputMode="numeric" maxLength={3} value={f.ageValue} onChange={(v) => set('ageValue', v)} /></Field><Field label="Age in"><Select value={f.ageUnit} onChange={(v) => set('ageUnit', v)} options={AGE} /></Field><Field label="Why tagged"><Select value={f.reason} placeholder="Not set" onChange={(v) => set('reason', v)} options={REASONS} /></Field></div></>;
}
export function Replacement({ f, set, errors }: Pick<P, 'f' | 'set' | 'errors'>) {
  return <div className="cols"><Field label="Old tag number, if it replaces one"><Input value={f.replacesId} maxLength={20} autoComplete="off" onChange={(v) => set('replacesId', v)} /></Field>{f.replacesId.trim() && <Field label="Why a second tag?" hint="Federal rules ask for the reason and both numbers." error={errors.replaceNote}><Input value={f.replaceNote} maxLength={200} onChange={(v) => set('replaceNote', v)} /></Field>}</div>;
}
