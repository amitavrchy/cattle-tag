import { existsSync } from 'fs';
if (existsSync('.env')) process.loadEnvFile('.env');
/** Demo data for local development. In production it needs DEMO=true. */
async function main() {
  const { env } = await import('../src/app.env'); if (env.NODE_ENV === 'production' && !env.DEMO) throw new Error('Demo data needs development or DEMO=true');
  const { randomUUID } = await import('crypto'); const { PrismaClient } = await import('@prisma/client'); const { hashPassword } = await import('../src/platform/crypto');
  const db = new PrismaClient(), received = new Date(Date.now() - 20 * 3_600_000), clock = { receivedAt: received, dueAt: new Date(received.getTime() + 48 * 3_600_000) }, agency = 'State animal health office (demo)';
  const known = await db.user.findUnique({ where: { email: 'clinic@demo.test' } });
  if (known) {
    // The 48 hours of the demo request run out in real time, so an old one starts again.
    const { count } = await db.recordRequest.updateMany({ where: { orgId: known.orgId!, agency, status: 'open', dueAt: { lt: new Date(Date.now() + 6 * 3_600_000) } }, data: clock });
    console.log(count ? 'Demo data already exists. Its records request starts again' : 'Demo data already exists'); return db.$disconnect();
  }
  const passwordHash = await hashPassword('demo-password-1'); const org = await db.organization.create({ data: { name: 'Sandhills Veterinary (demo)' } });
  const admin = await db.user.create({ data: { email: 'clinic@demo.test', name: 'Robin Demo', role: 'CLINIC_ADMIN', orgId: org.id, passwordHash } });
  const vet = await db.user.create({ data: { email: 'vet@demo.test', name: 'Dr. Lee Demo', role: 'VET', orgId: org.id, passwordHash, licenseNumber: 'DEMO-1', accreditation: 'DEMO-2' } });
  const ps = []; for (const [code, name, ownerName] of [['00DEMO1', 'North pasture', 'Bill Ray'], ['00DEMO2', 'Creek lot', 'Joan Hart'], ['00DEMO3', 'Feed yard', 'Hart & Sons']]) ps.push(await db.premises.create({ data: { orgId: org.id, code, name, ownerName } }));
  const breeds = ['AN', 'HE', 'CH', 'SM']; let seq = 0;
  for (let i = 0; i < 86; i++) {
    const id = randomUUID(), at = new Date(Date.now() - (i * 3.7 + 0.2) * 86_400_000), full = i % 9 !== 0;
    const d = { eid: i === 12 ? '982000000000012' : `840003${100000000 + i * 137}`, vetId: i % 4 ? vet.id : admin.id, premisesId: i % 13 === 5 ? null : ps[i % 3].id, visualId: String(100 + i), breed: full ? breeds[i % 4] : null, sex: i % 3 ? 'F' : 'M', ageValue: full ? 1 + (i % 6) : null, ageUnit: full ? 'Y' : null };
    await db.tagRecord.create({ data: { id, orgId: org.id, ...d, appliedAt: at, syncSeq: ++seq, revisions: { create: { version: 1, actorId: d.vetId, changes: { ...d, appliedAt: at.toISOString() } } } } });
  }
  await db.organization.update({ where: { id: org.id }, data: { syncSeq: seq } });
  await db.recordRequest.create({ data: { orgId: org.id, agency, ...clock, scope: { premisesId: ps[1].id, from: null, to: null, eids: [] } } });
  console.log('Demo accounts: clinic@demo.test, vet@demo.test. Password: demo-password-1'); await db.$disconnect();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
