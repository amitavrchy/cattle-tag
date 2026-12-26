import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../kit/api';
import { useUser } from '../kit/auth';
import { plural } from '../kit/format';
import { useTitle } from '../kit/hooks';
import { Button, Field, Input, messageOf, Notice, Status } from '../kit/ui';
import { Eid, GAPS, localInput, useClinic } from '../shared/bits';
import { APP, Tag } from '../types';
import { BLANK, check, Common, Form, Replacement, toFields } from './TagFields';

interface Entry { key: number; eid: string; tag?: Tag; error?: string; known?: boolean }
/** One field to scan into. Everything that stays the same for the group is set once on the right. */
export default function Chute() {
  useTitle('Tag cattle', APP);
  const me = useUser(), clinic = useClinic(), input = useRef<HTMLInputElement>(null);
  const [f, setF] = useState<Form>({ ...BLANK, vetId: me.role === 'STAFF' ? '' : me.id }), [errors, setErrors] = useState<ReturnType<typeof check>>({}), [log, setLog] = useState<Entry[]>([]), [busy, setBusy] = useState(false), [when, setWhen] = useState('');
  const queue = useRef<Promise<unknown>>(Promise.resolve()), n = useRef(0), waiting = useRef(0);
  useEffect(() => { input.current?.focus(); }, []);
  const set = (k: keyof Form, v: string) => { setF((s) => ({ ...s, [k]: v })); setErrors((e) => ({ ...e, [k]: undefined })); };
  const save = (e: FormEvent) => {
    e.preventDefault();
    const eid = f.eid.trim(), form = { ...f, appliedAt: when || localInput() }, bad = check(form);
    setErrors(bad); if (!eid || Object.values(bad).some(Boolean)) return;
    // The box clears at once, so a fast reader never waits. Saves run one after another, in order.
    const key = ++n.current, at = (when ? new Date(when) : new Date()).toISOString(); setF((s) => ({ ...s, eid: '', visualId: '', replacesId: '', replaceNote: '' })); setLog((l) => [{ key, eid }, ...l]); setBusy(true); waiting.current++;
    const put = (x: Partial<Entry>) => setLog((l) => l.map((r) => (r.key === key ? { ...r, ...x } : r)));
    queue.current = queue.current.then(async () => { try { put({ tag: await api.post<Tag>('/v1/tags', { ...toFields(form), appliedAt: at }) }); } catch (x) { put({ error: messageOf(x), known: x instanceof ApiError && x.status === 409 }); } finally { if (!--waiting.current) setBusy(false); } });
    input.current?.focus();
  };
  useEffect(() => { if (!busy) return; const stop = (e: BeforeUnloadEvent) => e.preventDefault(); window.addEventListener('beforeunload', stop); return () => window.removeEventListener('beforeunload', stop); }, [busy]);
  const saved = log.filter((l) => l.tag).length, failed = log.filter((l) => l.error).length;
  return <><header className="page-head"><h1>Tag cattle</h1><p className="hint">This page needs a connection. In the field, use the phone app.</p></header>
    <form className="chute" onSubmit={save} noValidate><div className="stack"><div className="scan"><label htmlFor="scan">Scan or type the 15-digit number</label><input ref={input} id="scan" className="input" value={f.eid} onChange={(e) => set('eid', e.target.value)} autoComplete="off" spellCheck={false} maxLength={40} aria-describedby="scan-h" /><p id="scan-h">A reader in keyboard mode saves each animal by itself. By hand, press Enter.</p></div>
      <div className="cols"><Field label="Visual tag"><Input value={f.visualId} maxLength={30} autoComplete="off" onChange={(v) => set('visualId', v)} /></Field></div><Replacement f={f} set={set} errors={errors} /><div><Button type="submit" kind="primary">Save this animal</Button></div>
      <section aria-live="polite" className="stack" style={{ gap: '.25rem' }}><h2>{log.length ? `This session: ${plural(saved, 'animal')} saved${failed ? `, ${failed} not saved` : ''}` : 'This session'}</h2>{log.length ? <ul className="log">{log.slice(0, 200).map((l) => <li key={l.key}><Eid eid={l.tag?.eid ?? l.eid} official={l.tag?.official ?? !l.error} to={l.tag && `/records/${l.tag.id}`} />{l.tag ? <><Status tone="good">Saved</Status>{!l.tag.official && <Status tone="warn">{l.tag.idMessage}</Status>}{l.tag.gaps.filter((g) => g !== 'not_official_id').length > 0 && <span className="hint">{l.tag.gaps.filter((g) => g !== 'not_official_id').map((g) => GAPS[g]).join(', ')}</span>}</> : l.error ? <><Status tone={l.known ? 'warn' : 'bad'}>{l.error}</Status>{l.known ? <Link to={`/records?search=${encodeURIComponent(l.eid.replace(/\D/g, ''))}`}>See the record</Link> : <Button onClick={() => { set('eid', l.eid); setLog((x) => x.filter((r) => r.key !== l.key)); input.current?.focus(); }}>Fix and retry</Button>}</> : <Status tone="neutral">Saving</Status>}</li>)}</ul> : <p>Animals show up here as you scan them.</p>}</section></div>
      <aside className="box"><h2>Same for the whole group</h2>{clinic.ready && !clinic.premises.length && <Notice tone="info"><Link to="/premises">Add a premises</Link> so each tag can be traced to a place.</Notice>}<Common f={f} set={set} errors={errors} vets={clinic.vets} premises={clinic.premises} lockVet={me.role === 'VET'} /><Field label="Tagged at" hint="Leave empty to use the moment of each scan."><Input type="datetime-local" max={localInput()} value={when} onChange={setWhen} /></Field></aside></form></>;
}
