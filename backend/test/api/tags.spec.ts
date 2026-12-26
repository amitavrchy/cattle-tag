import { randomUUID } from 'crypto';
import { boot, Ctx, PASSWORD } from './app';

let c: Ctx, admin: ReturnType<Ctx['as']>, vet: typeof admin, staff: typeof admin, rival: typeof admin, vetId: string, premisesId: string;
const E = (n: number) => `840003${String(100000000 + n)}`;
const fields = (n: number, o: object = {}) => ({ eid: E(n), appliedAt: '2026-05-01T17:00:00.000Z', premisesId, breed: 'AN', sex: 'F', ageValue: 2, ageUnit: 'Y', ...o });
const item = (n: number, o: object = {}, id = randomUUID(), baseVersion = 0) => ({ id, baseVersion, fields: fields(n, o) });
const push = async (u: typeof admin, ...items: object[]) => (await u.post('/v1/sync/push').send({ items }).expect(200)).body.results;
beforeAll(async () => {
  c = await boot();
  const reg = async (e: string) => c.as((await c.http().post('/v1/auth/register').send({ email: e, password: PASSWORD, name: 'Admin', role: 'CLINIC_ADMIN', organizationName: `Clinic ${e}` }).expect(201)).body.accessToken);
  admin = await reg('a@v.com'); rival = await reg('r@v.com');
  const add = async (e: string, role: string) => { const r = (await admin.post('/v1/team').send({ email: e, name: `Dr ${role}`, role }).expect(201)).body; return { id: r.user.id, u: c.as((await c.http().post('/v1/auth/login').send({ email: e, password: r.temporaryPassword }).expect(200)).body.accessToken) }; };
  const v = await add('v@v.com', 'VET'); vet = v.u; vetId = v.id; staff = (await add('s@v.com', 'STAFF')).u;
  premisesId = (await admin.post('/v1/premises').send({ code: '00abcd1', name: 'North pasture', ownerName: 'Bill Ray' }).expect(201)).body.id;
});
afterAll(() => c.app.close());

it('syncs a day of work, and a repeated upload changes nothing', async () => {
  const items = [item(1), item(2), item(3)];
  expect((await push(vet, ...items)).map((r: any) => r.status)).toEqual(['created', 'created', 'created']);
  expect((await push(vet, ...items)).map((r: any) => r.status)).toEqual(['unchanged', 'unchanged', 'unchanged']);
  expect((await vet.get('/v1/tags').expect(200)).body.total).toBe(3);
});
it('does not let one bad record block the others', async () => { expect((await push(vet, item(4), { ...item(5), fields: fields(5, { eid: '123' }) }, item(1), item(6))).map((r: any) => r.status)).toEqual(['created', 'rejected', 'duplicate', 'created']); });
it('records a tag once when two phones upload it together', async () => {
  const r = await Promise.all(Array.from({ length: 6 }, () => push(vet, item(50)))); expect(r.flat().map((x) => x.status).sort()).toEqual(['created', ...Array(5).fill('duplicate')]);
});
it('reports a conflict instead of overwriting a clinic edit', async () => {
  const it0 = item(10); const [made] = await push(vet, it0);
  await admin.put(`/v1/tags/${it0.id}`).send({ baseVersion: 1, fields: { ...it0.fields, vetId, breed: 'HE' } }).expect(200);
  expect((await push(vet, it0))[0].status).toBe('unchanged');
  const [clash] = await push(vet, { ...it0, baseVersion: made.record.version, fields: fields(10, { breed: 'CH' }) }); expect(clash).toMatchObject({ status: 'conflict', record: { breed: 'HE', version: 2 } });
  expect((await push(vet, { ...it0, baseVersion: 2, fields: fields(10, { breed: 'CH' }) }))[0].status).toBe('updated');
  const d = (await admin.get(`/v1/tags/${it0.id}`).expect(200)).body; expect(d.revisions.map((x: any) => x.version)).toEqual([3, 2, 1]); expect(d.revisions[0].changes).toEqual({ breed: { from: 'HE', to: 'CH' } });
});
it('pulls every change once by cursor', async () => {
  const all = (await vet.get('/v1/sync/pull?since=0').expect(200)).body; expect(all.records).toHaveLength((await vet.get('/v1/tags')).body.total);
  expect((await vet.get(`/v1/sync/pull?since=${all.cursor}`)).body.records).toHaveLength(0);
  await push(vet, item(20)); expect((await vet.get(`/v1/sync/pull?since=${all.cursor}`)).body.records.map((r: any) => r.eid)).toEqual([E(20)]);
});
it('separates clinics and roles', async () => {
  const id = (await vet.get('/v1/tags')).body.items[0].id;
  await rival.get(`/v1/tags/${id}`).expect(404); await rival.post(`/v1/tags/${id}/void`).send({ reason: 'nope' }).expect(404); expect((await rival.get('/v1/tags')).body.total).toBe(0);
  expect((await push(rival, { ...item(1), id, fields: { eid: E(1), appliedAt: '2026-05-01T17:00:00Z' } }))[0]).toMatchObject({ status: 'rejected' });
  await staff.post(`/v1/tags/${id}/void`).send({ reason: 'nope' }).expect(403); await vet.get('/v1/team').expect(403);
  await staff.post('/v1/tags').send(fields(30)).expect(400); expect((await staff.post('/v1/tags').send(fields(30, { vetId })).expect(201)).body.vet.id).toBe(vetId);
  expect((await vet.post('/v1/tags').send(fields(31, { vetId: randomUUID() })).expect(201)).body.vet.id).toBe(vetId);
});
it('voids without deleting and frees the number', async () => {
  const r = (await vet.post('/v1/tags').send(fields(40)).expect(201)).body; await vet.post(`/v1/tags/${r.id}/void`).send({ reason: 'Wrong animal' }).expect(200);
  await vet.post('/v1/tags').send(fields(40)).expect(201); expect(await c.db.tagRecord.count({ where: { eid: E(40) } })).toBe(2);
});
it('answers an official request, naming tags it does not have', async () => {
  const r = (await admin.post('/v1/requests').send({ agency: 'NDA', receivedAt: new Date(Date.now() - 3_600_000).toISOString(), eids: [E(1), E(2), E(999)] }).expect(201)).body;
  expect(r).toMatchObject({ matching: 2, missingEids: [E(999)], hoursLeft: 47, overdue: false });
  expect((await admin.get(`/v1/requests/${r.id}/file?format=csv`).expect(200)).text.trim().split('\r\n')).toHaveLength(3);
  expect(await c.db.notification.count({ where: { subjectId: r.id } })).toBe(2);
  expect((await admin.post(`/v1/requests/${r.id}/answer`).expect(200)).body).toMatchObject({ status: 'answered', recordCount: 2 }); await admin.post(`/v1/requests/${r.id}/answer`).expect(409);
  await rival.get(`/v1/requests/${r.id}/file`).expect(404);
});
it('checks an import before saving it', async () => {
  const csv = `official_id,applied_at,premises_id,veterinarian,sex\n${E(60)},5/1/2026,00ABCD1,Dr VET,F\n${E(60)},2026-05-01,,,\n${E(1)},2026-05-01,,,\n12,2026-05-01,,,\n${E(61)},2026-05-01,ZZZ9999,,\n`;
  const go = (q: string) => vet.post(`/v1/tags/import${q}`).attach('file', Buffer.from(csv), 'a.csv').expect(200);
  const before = (await vet.get('/v1/tags')).body.total; expect((await go('')).body).toMatchObject({ ready: 1, created: 0, duplicates: 2, errors: 2 }); expect((await vet.get('/v1/tags')).body.total).toBe(before);
  expect((await go('?commit=true')).body.created).toBe(1);
});
it('exports, filters by local day, logs movements and summarises', async () => {
  const x = await admin.get('/v1/tags/export?format=vet-cvi').buffer(true).expect(200); expect(x.headers['content-disposition']).toContain('.xlsx');
  await vet.post('/v1/tags').send(fields(70, { appliedAt: '2026-06-02T04:30:00.000Z' })).expect(201); // 11:30 pm on June 1 in Nebraska
  expect((await vet.get('/v1/tags?from=2026-06-01&to=2026-06-01')).body.total).toBe(1);
  const ids = (await vet.get('/v1/tags?search=ray')).body.items.slice(0, 2).map((r: any) => r.id); expect(ids).toHaveLength(2);
  expect((await vet.post('/v1/movements').send({ movedOn: '2026-06-10', purpose: 'sale', origin: 'NE ranch', destination: 'KS yard', destState: 'KS', recordIds: ids }).expect(201)).body).toMatchObject({ count: 2, warnings: [expect.stringMatching(/CVI/)] });
  const d = (await admin.get('/v1/dashboard').expect(200)).body; expect(d.total).toBe((await admin.get('/v1/tags')).body.total); expect(d.completePercent).toBeGreaterThan(80);
});
