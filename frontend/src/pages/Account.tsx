import { api } from '../kit/api';
import { useUser } from '../kit/auth';
import { useForm, useLoad, useTitle } from '../kit/hooks';
import { PasswordForm } from '../kit/pages';
import { Button, Field, Input, Loaded, Problem, useToast } from '../kit/ui';
import { APP, Vet } from '../types';
function Licence({ v }: { v: Vet }) {
  const toast = useToast(), f = useForm({ licenseNumber: v.licenseNumber ?? '', accreditation: v.accreditation ?? '' }, () => ({}), async (x) => { await api.patch('/v1/vets/me', x); toast('Saved'); });
  return <form {...f.bind} className="stack narrow"><h2>Your credentials</h2><p>They are printed on the PDF you send to officials.</p><Problem error={f.error} /><Field label="State license number"><Input maxLength={40} value={f.values.licenseNumber} onChange={(x) => f.set('licenseNumber', x)} /></Field><Field label="USDA accreditation number"><Input maxLength={40} value={f.values.accreditation} onChange={(x) => f.set('accreditation', x)} /></Field><div><Button type="submit" kind="primary" busy={f.busy}>Save credentials</Button></div></form>;
}
export default function Account() {
  useTitle('Account', APP);
  const me = useUser(), vet = !me.mustChangePassword && ['VET', 'CLINIC_ADMIN'].includes(me.role), vets = useLoad(async () => (vet ? (await api.get<Vet[]>('/v1/vets')).find((v) => v.id === me.id) ?? null : null), [vet]);
  return <><header className="stack"><h1>Account</h1><p>Signed in as {me.email}</p></header>{vet && <Loaded from={vets}>{(v) => (v ? <Licence v={v} /> : null)}</Loaded>}<PasswordForm /></>;
}
