import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, query, saveBlob } from '../kit/api';
import { useUser } from '../kit/auth';
import { plural } from '../kit/format';
import { useAction, useTitle } from '../kit/hooks';
import { Button, Field, FileDrop, Notice, Problem, Select } from '../kit/ui';
import { useClinic } from '../shared/bits';
import { APP } from '../types';

interface Report { rows: number; committed: boolean; ready: number; created: number; duplicates: number; errors: number; report: { row: number; status: string; message?: string }[] }
const SAMPLE = 'official_id,applied_at,veterinarian,premises_id,visual_id,breed,sex,age,age_unit,date_of_birth,description,replaces_id,replacement_reason\r\n840003123456789,2026-05-01,,,101,Angus,F,14,M,,,,\r\n';
export default function Import() {
  useTitle('Import records', APP);
  const me = useUser(), { vets } = useClinic(), [vet, setVet] = useState(me.role === 'STAFF' ? '' : me.id), [file, setFile] = useState<File>(), [r, setR] = useState<Report>();
  const send = (f: File, commit: boolean) => api.upload<Report>(`/v1/tags/import${query({ commit: commit && 'true', vetId: vet })}`, f);
  const check = useAction(async (f: File) => { setFile(f); setR(undefined); setR(await send(f, false)); }), save = useAction(async () => setR(await send(file!, true)));
  return <><header className="stack"><h1>Import records</h1><p>Bring in tags you already recorded elsewhere. You see what will happen before anything is saved.</p><div><Button onClick={() => saveBlob(new Blob([SAMPLE], { type: 'text/csv' }), 'tag-import-template.csv')}>Download the template</Button></div></header>
    <div className="narrow"><Field label="Veterinarian for rows that name none"><Select value={vet} placeholder="Choose" disabled={me.role === 'VET'} onChange={(v) => { setVet(v); setR(undefined); }} options={vets.map((v) => [v.id, v.name] as const)} /></Field></div>{!r?.committed && <FileDrop accept=".csv,text/csv" busy={check.busy} onFile={(f) => void check.run(f)} label={file ? `Choose another file (now: ${file.name})` : 'Choose a CSV file'} hint="Or drop it here" />}<Problem error={check.error ?? save.error} />
    {r && <section className="stack" aria-live="polite">{r.committed ? <Notice tone="good" title={`${plural(r.created, 'record')} imported`} action={<Link className="btn" to="/records">See the records</Link>}>{r.duplicates + r.errors > 0 && `${r.duplicates + r.errors} rows were left out.`}</Notice> : <Notice tone={r.ready ? 'info' : 'warn'} title={`${r.ready} of ${plural(r.rows, 'row')} can be imported`} action={r.ready ? <Button kind="primary" busy={save.busy} onClick={() => void save.run()}>Import {plural(r.ready, 'record')}</Button> : undefined}>{r.duplicates > 0 && `${r.duplicates} already recorded. `}{r.errors > 0 && `${r.errors} have a problem. `}{r.duplicates + r.errors > 0 && 'These rows will be left out.'}</Notice>}
      {r.report.length > 0 && <div className="table-wrap"><table><thead><tr><th>Row</th><th>Why it is left out</th></tr></thead><tbody>{r.report.map((x) => <tr key={x.row}><td>{x.row}</td><td>{x.message}</td></tr>)}</tbody></table></div>}</section>}</>;
}
