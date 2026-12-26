import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../kit/api';
import { DemoDoors } from '../kit/demo';
import { useDebounced, useTitle } from '../kit/hooks';
import { messageOf } from '../kit/ui';
import { APP, EidCheck } from '../types';

function BigTag() {
  const [v, set] = useState('840 003 123 456 789'), wanted = useDebounced(v.trim(), 350), id = useId(), [r, setR] = useState<{ text: string; ok?: boolean }>({ text: '' });
  useEffect(() => { if (!wanted) { setR({ text: 'Type a number or scan a tag' }); return; } let on = true; api.get<EidCheck>(`/v1/eid/${encodeURIComponent(wanted)}`).then((x) => { if (on) setR({ text: x.message, ok: x.official }); }, (e) => { if (on) setR({ text: messageOf(e) }); }); return () => { on = false; }; }, [wanted]);
  return <div className="bigtag"><div><label htmlFor={id}>Check a tag number</label><input id={id} value={v} onChange={(e) => set(e.target.value)} inputMode="numeric" autoComplete="off" spellCheck={false} maxLength={40} /><output htmlFor={id} aria-live="polite">{r.text}</output></div></div>;
}
export default function Landing() {
  useTitle('Official tag records for vet clinics', APP);
  return <main id="main"><div className="gate"><div className="gate-in"><div className="copy"><h1>Tag at the chute. Find it five years later.</h1><p>Scan each animal, even without signal. The clinic gets a clean record of every official tag, ready for a certificate or a records request.</p><Link className="btn btn-primary" to="/register">Set up your clinic</Link></div><BigTag /></div></div>
    <div className="site"><DemoDoors /></div><div className="site"><section><h2>No signal, no problem</h2><p>The phone app saves every scan on the phone and sends it when you are back in range. If two people changed the same animal, you choose which version to keep.</p></section>
      <section><h2>Fits the certificate you use</h2><p>Export the VET-CVI spreadsheet with its nine columns already filled, or a plain CSV for any other system.</p></section>
      <section><h2>48 hours, counted for you</h2><p>When animal health officials ask for records, log the request. The clock starts, the matching tags are found, and the file is ready to send.</p></section></div>
    <div className="foot"><p>Federal rules: tags must be readable by eye and electronically since November 5, 2024, records are kept for five years, and officials get them within 48 hours of asking (<a href="https://www.law.cornell.edu/cfr/text/9/86.3">9 CFR 86.3</a>). Not every animal needs an official tag. Your state veterinarian has the final word.</p><p><Link to="/about">About this project</Link></p></div></main>;
}
