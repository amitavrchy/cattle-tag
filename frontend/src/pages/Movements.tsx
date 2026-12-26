import { Link } from 'react-router-dom';
import { api } from '../kit/api';
import { shortDay } from '../kit/format';
import { useLoad, useTitle } from '../kit/hooks';
import { Empty, Loaded, Status } from '../kit/ui';
import { APP, Movement } from '../types';
import { PURPOSE } from './Records';
export default function Movements() {
  useTitle('Movements', APP);
  const list = useLoad(() => api.get<Movement[]>('/v1/movements'), []), pick = <Link className="btn btn-primary" to="/records">Choose animals to move</Link>;
  return <><header className="page-head"><h1>Movements</h1>{list.data?.length ? pick : null}</header><Loaded from={list}>{(rows) => rows.length ? <div className="table-wrap"><table><thead><tr><th>Date</th><th>From</th><th>To</th><th>Purpose</th><th>Certificate</th><th className="num">Animals</th></tr></thead><tbody>{rows.map((m) => <tr key={m.id}><td>{shortDay(m.movedOn)}</td><td>{m.origin}</td><td>{m.destination}, {m.destState}</td><td>{PURPOSE.find(([k]) => k === m.purpose)?.[1]}</td><td>{m.cviNumber ?? (m.destState !== 'NE' ? <Status tone="warn">None recorded</Status> : '')}</td><td className="num">{m._count?.tags}</td></tr>)}</tbody></table></div> : <Empty title="No movements yet" action={pick}>Select animals under Records, then record where they went.</Empty>}</Loaded></>;
}
