import { Link } from 'react-router-dom';
import { api } from '../kit/api';
import { month as monthName, moment, plural } from '../kit/format';
import { useLoad, useTitle } from '../kit/hooks';
import { Empty, Loaded } from '../kit/ui';
import { GAPS } from '../shared/bits';
import { APP, Dashboard as D, Request48 } from '../types';

export function Clock({ r }: { r: Request48 }) { const h = Math.abs(r.hoursLeft); return <div className="clock">{h >= 1 ? `${Math.floor(h)} h` : `${Math.round(h * 60)} min`}<small>{r.overdue ? 'past due' : 'left'}</small></div>; }
export const urgency = (r: Request48) => (r.overdue || r.hoursLeft <= 6 ? 'bad' : r.hoursLeft <= 24 ? 'warn' : 'info');
function Months({ rows }: { rows: D['monthly'] }) {
  const now = new Date(), list = Array.from({ length: 12 }, (_, i) => { const d = new Date(Date.UTC(now.getFullYear(), now.getMonth() - 11 + i, 15)), k = d.toISOString().slice(0, 7); return { k, n: rows.find((r) => r.month === k)?.count ?? 0, short: d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }) }; });
  const max = Math.max(1, ...list.map((x) => x.n));
  return <figure style={{ margin: 0 }}><div className="months">{list.map((x) => { const h = `${(x.n / max) * 88}%`; return <button key={x.k} type="button" aria-label={`${monthName(x.k)}: ${plural(x.n, 'tag')}`} style={{ '--h': h } as React.CSSProperties}><b>{x.n} in {monthName(x.k)}</b><i style={{ height: x.n ? `max(3px, ${h})` : 0 }} /></button>; })}</div><div className="month-names" aria-hidden="true">{list.map((x, i) => <span key={x.k}>{i % 2 ? '' : x.short}</span>)}</div></figure>;
}
export default function Dashboard() {
  useTitle('Overview', APP);
  const load = useLoad(() => api.get<D>('/v1/dashboard'), []);
  return <><header className="page-head"><h1>Overview</h1><Link className="btn btn-primary" to="/tag">Tag cattle</Link></header><Loaded from={load}>{(d) => <>
    {d.openRequests.map((r) => <Link key={r.id} to="/requests" className={`duty tone-${urgency(r)}`} style={{ textDecoration: 'none', color: 'inherit' }}><Clock r={r} /><div><strong>{r.agency} asked for records</strong><p>{plural(r.matching, 'record')} match. Answer by {moment(r.dueAt)}.</p></div><span className="btn">Prepare the answer</span></Link>)}
    {!d.total ? <Empty title="No tags recorded yet" action={<div className="row"><Link className="btn btn-primary" to="/tag">Tag cattle</Link><Link className="btn" to="/records/import">Import a spreadsheet</Link></div>}>Scan your first animal here or in the phone app, or bring in the records you already have.</Empty>
      : <div className="board"><section className="box"><h2>Tags in the last 12 months</h2><Months rows={d.monthly} /><p className="hint">{plural(d.total, 'record')} in all. Records are kept for at least {d.retentionYears} years and are never deleted.</p></section>
        <div className="stack"><section className="box"><h2>{d.completePercent}% of records are complete</h2>{Object.keys(d.gaps).length ? <ul className="gaps">{Object.entries(d.gaps).sort((a, b) => b[1] - a[1]).map(([k, n]) => <li key={k}><span>{GAPS[k] ?? k}</span><b>{n}</b></li>)}</ul> : <p>Every record has what a trace needs.</p>}</section>
          <section className="box"><h2>By veterinarian</h2><ul className="gaps">{[...d.byVet].sort((a, b) => b.count - a.count).map((v) => <li key={v.name}><span>{v.name}</span><b>{v.count}</b></li>)}</ul></section></div></div>}</>}</Loaded></>;
}
