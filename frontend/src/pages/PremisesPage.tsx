import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../kit/api';
import { useForm, useLoad, useTitle } from '../kit/hooks';
import { Button, Dialog, Empty, Field, Input, Loaded, Problem, useToast } from '../kit/ui';
import { APP, Premises } from '../types';

const NEW = { code: '', name: '', ownerName: '', address: '', phone: '' };
export default function PremisesPage() {
  useTitle('Premises', APP);
  const list = useLoad(() => api.get<Premises[]>('/v1/premises'), []), [open, setOpen] = useState(false), toast = useToast();
  const f = useForm(NEW, (v) => ({ code: /^[A-Za-z0-9]{6,8}$/.test(v.code.trim()) ? undefined : '6 to 8 letters and digits', name: v.name.trim() ? undefined : 'Enter a name', ownerName: v.ownerName.trim() ? undefined : 'Enter the owner' }), async (v) => { await api.post('/v1/premises', Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x.trim()]).filter(([, x]) => x))); setOpen(false); f.setValues(NEW); toast('Premises added'); await list.reload(); }), v = f.values;
  return <><header className="page-head"><h1>Premises</h1><Button kind="primary" onClick={() => setOpen(true)}>Add premises</Button></header><Loaded from={list}>{(rows) => rows.length ? <div className="table-wrap"><table><thead><tr><th>Owner</th><th>Place</th><th>Premises ID</th><th>Phone</th><th className="num">Tags</th></tr></thead><tbody>{rows.map((p) => <tr key={p.id}><th scope="row">{p.ownerName}</th><td>{p.name}{p.address && <div className="hint">{p.address}</div>}</td><td>{p.code}</td><td>{p.phone}</td><td className="num"><Link to={`/records?premisesId=${p.id}`}>{p._count?.tags ?? 0}</Link></td></tr>)}</tbody></table></div> : <Empty title="No premises yet">Add each ranch once. Then every tag can be traced to a place.</Empty>}</Loaded>
    <Dialog open={open} onClose={() => setOpen(false)} title="Add premises"><form {...f.bind} className="stack"><Problem error={f.error} /><Field label="Premises ID (PIN or LID)" hint="The state issues it. 6 to 8 letters and digits." error={f.errors.code}><Input maxLength={8} value={v.code} onChange={(x) => f.set('code', x.toUpperCase())} /></Field><div className="cols"><Field label="Owner" error={f.errors.ownerName}><Input maxLength={120} value={v.ownerName} onChange={(x) => f.set('ownerName', x)} /></Field><Field label="Place" hint="Such as Home place" error={f.errors.name}><Input maxLength={120} value={v.name} onChange={(x) => f.set('name', x)} /></Field></div><Field label="Address (optional)"><Input maxLength={200} value={v.address} onChange={(x) => f.set('address', x)} /></Field><Field label="Phone (optional)"><Input type="tel" maxLength={30} value={v.phone} onChange={(x) => f.set('phone', x)} /></Field><div><Button type="submit" kind="primary" busy={f.busy}>Add premises</Button></div></form></Dialog></>;
}
