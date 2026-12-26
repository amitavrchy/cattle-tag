import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, TagRecord } from '@prisma/client';
import { randomUUID } from 'crypto';
import { env } from '../app.env';
import { AuditService } from '../platform/audit.service';
import type { Actor } from '../platform/context';
import { sha256 } from '../platform/crypto';
import { readCsv } from '../platform/csv';
import { isIsoDate } from '../platform/dates';
import { NotificationService } from '../platform/notifications';
import { PrismaService } from '../platform/prisma.service';
import { parseEid, recordGaps, requestDueAt, RETENTION_YEARS } from '../rules/eid';
import { ExportRow, recordsCsv, recordsPdf, vetCviWorkbook } from '../rules/exports';
import type { MovementDto, PremisesDto, PushItemDto, RequestDto, TagFieldsDto, TagQueryDto } from './tags.dto';

type Tx = Prisma.TransactionClient;
const FIELDS = ['eid', 'vetId', 'premisesId', 'appliedAt', 'visualId', 'breed', 'sex', 'ageValue', 'ageUnit', 'dob', 'description', 'reason', 'replacesId', 'replaceNote', 'latitude', 'longitude'] as const;
type Clean = Record<(typeof FIELDS)[number], string | number | null> & { eid: string; vetId: string; appliedAt: string };
const include = { vet: { select: { id: true, name: true, licenseNumber: true, accreditation: true } }, premises: true } as const;
type Full = Prisma.TagRecordGetPayload<{ include: typeof include }>;
export type PushStatus = 'created' | 'updated' | 'unchanged' | 'duplicate' | 'conflict' | 'rejected';

const snapshot = (r: TagRecord): Clean => Object.fromEntries(FIELDS.map((k) => [k, k === 'appliedAt' ? r.appliedAt.toISOString() : r[k] ?? null])) as Clean;
const same = (a: Record<string, unknown>, b: Record<string, unknown>) => FIELDS.every((k) => (a[k] ?? null) === (b[k] ?? null));

@Injectable()
export class TagsService {
  constructor(private db: PrismaService, private audit: AuditService, private notes: NotificationService) {}

  view(r: Full) {
    const { orgId: _o, ...rest } = r;
    const id = parseEid(r.eid, r.appliedAt.toISOString().slice(0, 10));
    return { ...rest, idClass: id.class, official: id.official, idMessage: id.message, gaps: recordGaps(r) };
  }
  /** Checks and normalises. Throws BadRequest with a message fit for the vet. */
  private async clean(a: Actor, f: TagFieldsDto, tx: Tx): Promise<Clean> {
    const appliedAt = new Date(f.appliedAt);
    if (appliedAt.getTime() > Date.now() + 10 * 60_000) throw new BadRequestException('The tag date cannot be in the future');
    const id = parseEid(f.eid, appliedAt.toISOString().slice(0, 10));
    if (!id.eid) throw new BadRequestException(id.message);
    const vetId = a.role === 'VET' ? a.id : f.vetId;
    if (!vetId) throw new BadRequestException('Choose the veterinarian who applied the tag');
    if (a.role !== 'VET' && !(await tx.user.findFirst({ where: { id: vetId, orgId: a.orgId!, role: { in: ['VET', 'CLINIC_ADMIN'] } } }))) throw new BadRequestException('Choose a veterinarian from your clinic');
    if (f.premisesId && !(await tx.premises.findFirst({ where: { id: f.premisesId, orgId: a.orgId! } }))) throw new BadRequestException('Premises not found in your clinic');
    if (!!f.ageValue !== !!f.ageUnit) throw new BadRequestException('Enter both the age and its unit');
    if (f.dob && !isIsoDate(f.dob)) throw new BadRequestException('Enter a real birth date');
    let replacesId = f.replacesId?.trim() || null;
    if (replacesId) { const old = parseEid(replacesId, '2000-01-01'); replacesId = old.eid ?? replacesId.toUpperCase().replace(/[\s-]/g, ''); if (replacesId === id.eid) throw new BadRequestException('A tag cannot replace itself'); if (!/^[A-Z0-9]{7,15}$/.test(replacesId)) throw new BadRequestException('The replaced ID is not valid'); }
    const text = (v?: string | null) => v?.trim() || null;
    return { eid: id.eid, vetId, premisesId: f.premisesId ?? null, appliedAt: appliedAt.toISOString(), visualId: text(f.visualId), breed: text(f.breed), sex: f.sex ?? null, ageValue: f.ageValue ?? null, ageUnit: f.ageUnit ?? null, dob: f.dob ?? null, description: text(f.description), reason: f.reason ?? null, replacesId, replaceNote: text(f.replaceNote), latitude: f.latitude ?? null, longitude: f.longitude ?? null };
  }
  /** Takes the clinic's row lock. Changes in one clinic happen one at a time, so cursors have no gaps. */
  private async nextSeq(tx: Tx, orgId: string) { return (await tx.organization.update({ where: { id: orgId }, data: { syncSeq: { increment: 1 } }, select: { syncSeq: true } })).syncSeq; }

  private async insert(a: Actor, id: string, c: Clean, source: string, tx: Tx) {
    const seq = await this.nextSeq(tx, a.orgId!);
    const live = await tx.tagRecord.findFirst({ where: { orgId: a.orgId!, eid: c.eid, voidedAt: null }, include });
    if (live) return { status: 'duplicate' as const, record: live };
    const record = await tx.tagRecord.create({ data: { ...(c as any), id, orgId: a.orgId!, syncSeq: seq, source }, include });
    await tx.tagRevision.create({ data: { recordId: id, version: 1, actorId: a.id, changes: c } });
    await this.audit.log(a, 'tag.created', 'TagRecord', id, { source }, tx);
    return { status: 'created' as const, record };
  }

  /** One uploaded record. Safe to repeat: sending the same thing twice changes nothing. */
  private async apply(a: Actor, item: PushItemDto, source: string): Promise<{ status: PushStatus; record?: Full; message?: string }> {
    return this.db.$transaction(async (tx) => {
      const found = await tx.tagRecord.findUnique({ where: { id: item.id }, include });
      if (found && found.orgId !== a.orgId) return { status: 'rejected', message: 'This record id cannot be used' };
      const c = await this.clean(a, item.fields, tx);
      if (!found) {
        const r = await this.insert(a, item.id, c, source, tx);
        return r.status === 'duplicate' ? { ...r, message: `Tag ${c.eid} is already recorded` } : r;
      }
      const seq = await this.nextSeq(tx, a.orgId!);
      const cur = await tx.tagRecord.findUniqueOrThrow({ where: { id: item.id }, include });
      if (same(snapshot(cur), c)) return { status: 'unchanged', record: cur };
      if (item.baseVersion === 0) {
        // A retry of the original upload, after someone edited the record on the web.
        const first = await tx.tagRevision.findUnique({ where: { recordId_version: { recordId: item.id, version: 1 } } });
        if (first && same(first.changes as any, c)) return { status: 'unchanged', record: cur };
      }
      if (cur.voidedAt) return { status: 'conflict', record: cur, message: 'This record was voided at the clinic' };
      if (cur.version !== item.baseVersion) return { status: 'conflict', record: cur, message: 'This record was changed at the clinic after you last synced' };
      if (a.role === 'VET' && cur.vetId !== a.id) return { status: 'rejected', record: cur, message: 'Only the vet who applied the tag or the clinic can change it' };
      if (cur.eid !== c.eid && (await tx.tagRecord.findFirst({ where: { orgId: a.orgId!, eid: c.eid, voidedAt: null } }))) return { status: 'duplicate', record: cur, message: `Tag ${c.eid} is already recorded` };
      const before = snapshot(cur);
      const changes = Object.fromEntries(FIELDS.filter((k) => (before[k] ?? null) !== (c[k] ?? null)).map((k) => [k, { from: before[k] ?? null, to: c[k] ?? null }]));
      const record = await tx.tagRecord.update({ where: { id: item.id }, data: { ...(c as any), version: { increment: 1 }, syncSeq: seq }, include });
      await tx.tagRevision.create({ data: { recordId: item.id, version: record.version, actorId: a.id, changes: changes as Prisma.InputJsonValue } });
      await this.audit.log(a, 'tag.updated', 'TagRecord', item.id, { fields: Object.keys(changes) }, tx);
      return { status: 'updated', record };
    }, { timeout: 15_000 });
  }
  async push(a: Actor, items: PushItemDto[]) {
    const results = [];
    for (const item of items) {
      // One bad record must not block the rest of a day's work.
      try { const r = await this.apply(a, item, 'mobile'); results.push({ id: item.id, status: r.status, message: r.message, record: r.record && this.view(r.record) }); }
      catch (e) { if (!(e instanceof BadRequestException)) throw e; results.push({ id: item.id, status: 'rejected' as const, message: e.message }); }
    }
    return { results };
  }
  async pull(a: Actor, since: number) {
    const limit = 500;
    const rows = await this.db.tagRecord.findMany({ where: { orgId: a.orgId!, syncSeq: { gt: since } }, orderBy: { syncSeq: 'asc' }, take: limit, include });
    return { records: rows.map((r) => this.view(r)), cursor: rows.length ? rows[rows.length - 1].syncSeq : since, more: rows.length === limit };
  }

  async create(a: Actor, f: TagFieldsDto) {
    const r = await this.apply(a, { id: randomUUID(), baseVersion: 0, fields: f }, 'web');
    if (r.status !== 'created') throw new ConflictException(r.message);
    return this.view(r.record!);
  }
  async update(a: Actor, id: string, baseVersion: number, f: TagFieldsDto) {
    await this.get(a, id);
    const r = await this.apply(a, { id, baseVersion, fields: f }, 'web');
    if (r.status !== 'updated' && r.status !== 'unchanged') throw new ConflictException(r.message);
    return this.view(r.record!);
  }
  async get(a: Actor, id: string) {
    const r = await this.db.tagRecord.findFirst({ where: { id, orgId: a.orgId! }, include });
    if (!r) throw new NotFoundException('Record not found');
    return r;
  }
  async detail(a: Actor, id: string) {
    const r = await this.get(a, id);
    const [revisions, movements] = await Promise.all([this.db.tagRevision.findMany({ where: { recordId: id }, orderBy: { version: 'desc' } }), this.db.movement.findMany({ where: { tags: { some: { recordId: id } } }, orderBy: { movedOn: 'desc' } })]);
    const names = new Map((await this.db.user.findMany({ where: { id: { in: revisions.map((x) => x.actorId) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
    return { ...this.view(r), revisions: revisions.map((x) => ({ version: x.version, at: x.at, by: names.get(x.actorId), changes: x.changes })), movements };
  }
  /** Records are voided, never deleted: distribution records must be kept for five years. */
  async void(a: Actor, id: string, reason: string) {
    const r = await this.get(a, id);
    if (r.voidedAt) throw new ConflictException('This record is already voided');
    return this.db.$transaction(async (tx) => {
      const seq = await this.nextSeq(tx, a.orgId!);
      const u = await tx.tagRecord.update({ where: { id }, data: { voidedAt: new Date(), voidReason: reason, version: { increment: 1 }, syncSeq: seq }, include });
      await tx.tagRevision.create({ data: { recordId: id, version: u.version, actorId: a.id, changes: { voided: { from: null, to: reason } } } });
      await this.audit.log(a, 'tag.voided', 'TagRecord', id, undefined, tx);
      return this.view(u);
    });
  }

  private where(a: Actor, q: Pick<TagQueryDto, 'search' | 'premisesId' | 'vetId' | 'from' | 'to'> & { eids?: string[] }): Prisma.TagRecordWhereInput {
    const s = q.search?.trim(), digits = s?.replace(/[\s-]/g, '');
    return { orgId: a.orgId!, voidedAt: null, ...(q.premisesId ? { premisesId: q.premisesId } : {}), ...(q.vetId ? { vetId: q.vetId } : {}), ...(q.eids?.length ? { eid: { in: q.eids } } : {}),
      // Dates are days at the clinic (US Central), so evening work lands on the right day.
      ...(q.from || q.to ? { appliedAt: { ...(q.from ? { gte: central(q.from) } : {}), ...(q.to ? { lt: central(nextDay(q.to)) } : {}) } } : {}),
      ...(s ? { OR: [{ eid: { contains: digits } }, { replacesId: { contains: digits, mode: 'insensitive' } }, { visualId: { contains: s, mode: 'insensitive' } }, { premises: { OR: [{ code: { contains: s, mode: 'insensitive' } }, { ownerName: { contains: s, mode: 'insensitive' } }, { name: { contains: s, mode: 'insensitive' } }] } }] } : {}) };
  }
  async list(a: Actor, q: TagQueryDto) {
    const where = this.where(a, q), take = 50;
    const [rows, total] = await Promise.all([this.db.tagRecord.findMany({ where, include, orderBy: [{ appliedAt: 'desc' }, { id: 'asc' }], take, skip: ((q.page ?? 1) - 1) * take }), this.db.tagRecord.count({ where })]);
    return { items: rows.map((r) => this.view(r)), total };
  }
  private async render(rows: ExportRow[], format: string, clinic: string, title: string, note?: string) {
    if (format === 'vet-cvi') return { data: await vetCviWorkbook(rows), mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ext: 'xlsx' };
    if (format === 'pdf') return { data: await recordsPdf(rows, { clinic, title, generatedAt: new Date(), note }), mime: 'application/pdf', ext: 'pdf' };
    return { data: Buffer.from(recordsCsv(rows)), mime: 'text/csv; charset=utf-8', ext: 'csv' };
  }
  private clinic(a: Actor) { return this.db.organization.findUniqueOrThrow({ where: { id: a.orgId! } }); }
  async export(a: Actor, q: TagQueryDto) {
    const rows = await this.db.tagRecord.findMany({ where: this.where(a, q), include, orderBy: { appliedAt: 'asc' }, take: 20_000 });
    const out = await this.render(rows, q.format ?? 'csv', (await this.clinic(a)).name, 'Official identification records');
    await this.audit.log(a, 'tag.exported', 'TagRecord', null, { format: q.format ?? 'csv', count: rows.length });
    return { ...out, name: `tag-records.${out.ext}` };
  }

  /** Dry run unless `commit`. With commit, good rows are saved and the rest are reported. */
  async importCsv(a: Actor, buf: Buffer, commit: boolean, vetId?: string) {
    const rows = readCsv(buf, ['official_id', 'applied_at']);
    const premises = new Map((await this.db.premises.findMany({ where: { orgId: a.orgId! } })).map((p) => [p.code.toUpperCase(), p.id]));
    const vets = new Map((await this.db.user.findMany({ where: { orgId: a.orgId!, role: { in: ['VET', 'CLINIC_ADMIN'] } } })).map((v) => [v.name.toLowerCase(), v.id]));
    const report: { row: number; status: 'ready' | 'created' | 'duplicate' | 'error'; message?: string }[] = []; const seen = new Set<string>();
    for (const [i, r] of rows.entries()) {
      const row = i + 2;
      try {
        const applied = parseWhen(r.applied_at);
        if (r.premises_id && !premises.has(r.premises_id.toUpperCase())) throw new BadRequestException(`Premises ${r.premises_id.slice(0, 20)} is not set up yet`);
        const who = r.veterinarian ? vets.get(r.veterinarian.toLowerCase()) : vetId;
        if (r.veterinarian && !who) throw new BadRequestException(`Veterinarian "${r.veterinarian.slice(0, 40)}" is not in your clinic`);
        const unit = r.age_unit?.[0]?.toUpperCase();
        if (r.sex && !['M', 'F', 'S', 'N', 'X'].includes(r.sex[0].toUpperCase())) throw new BadRequestException('Sex must be M, F, S, N or X');
        if (r.age && (!/^\d+$/.test(r.age) || !['D', 'W', 'M', 'Y'].includes(unit))) throw new BadRequestException('Age needs a whole number and a unit');
        const fields: TagFieldsDto = { eid: r.official_id, vetId: who, premisesId: r.premises_id ? premises.get(r.premises_id.toUpperCase())! : null, appliedAt: applied, visualId: r.visual_id?.slice(0, 30), breed: r.breed?.slice(0, 40), sex: r.sex ? r.sex[0].toUpperCase() : null, ageValue: r.age ? Number(r.age) : null, ageUnit: r.age ? unit : null, dob: r.date_of_birth || null, description: r.description?.slice(0, 200), replacesId: r.replaces_id || null, replaceNote: r.replacement_reason?.slice(0, 200) };
        const c = await this.clean(a, fields, this.db);
        if (seen.has(c.eid)) { report.push({ row, status: 'duplicate', message: 'Listed twice in this file' }); continue; }
        seen.add(c.eid);
        if (commit) { const x = await this.apply(a, { id: randomUUID(), baseVersion: 0, fields }, 'import'); report.push(x.status === 'created' ? { row, status: 'created' } : { row, status: 'duplicate', message: x.message }); }
        else { const live = await this.db.tagRecord.findFirst({ where: { orgId: a.orgId!, eid: c.eid, voidedAt: null } }); report.push(live ? { row, status: 'duplicate', message: `Tag ${c.eid} is already recorded` } : { row, status: 'ready' }); }
      } catch (e) { if (!(e instanceof BadRequestException)) throw e; report.push({ row, status: 'error', message: e.message }); }
    }
    const count = (s: string) => report.filter((x) => x.status === s).length;
    return { rows: rows.length, committed: commit, ready: count('ready'), created: count('created'), duplicates: count('duplicate'), errors: count('error'), report: report.filter((x) => x.status === 'duplicate' || x.status === 'error').slice(0, 500) };
  }

  // Premises
  premises(a: Actor) { return this.db.premises.findMany({ where: { orgId: a.orgId! }, orderBy: { ownerName: 'asc' }, include: { _count: { select: { tags: true } } } }); }
  async addPremises(a: Actor, dto: PremisesDto) { const p = await this.db.premises.create({ data: { ...dto, code: dto.code.toUpperCase(), orgId: a.orgId! } }); await this.audit.log(a, 'premises.created', 'Premises', p.id); return p; }

  // Official requests: 48 hours from receipt, 9 CFR 86.3(d)
  async addRequest(a: Actor, dto: RequestDto) {
    const receivedAt = new Date(dto.receivedAt);
    if (receivedAt.getTime() > Date.now() + 60_000) throw new BadRequestException('The request cannot arrive in the future');
    const dueAt = requestDueAt(receivedAt);
    const eids = dto.eids?.map((e) => parseEid(e, '2000-01-01').eid ?? e.trim()).filter(Boolean);
    const r = await this.db.recordRequest.create({ data: { orgId: a.orgId!, agency: dto.agency, contact: dto.contact, receivedAt, dueAt, scope: { premisesId: dto.premisesId ?? null, from: dto.from ?? null, to: dto.to ?? null, eids: eids ?? [] } } });
    await this.audit.log(a, 'request.logged', 'RecordRequest', r.id);
    const admins = await this.db.user.findMany({ where: { orgId: a.orgId!, role: 'CLINIC_ADMIN', disabledAt: null, email: { not: null } } });
    for (const u of admins) for (const h of [24, 6]) {
      const sendAt = new Date(dueAt.getTime() - h * 3_600_000);
      if (sendAt > new Date()) await this.notes.queue({ channel: 'email', to: u.email!, subject: `${h} hours left to answer a records request`, body: `${dto.agency} asked for tag records. The answer is due ${dueAt.toISOString().slice(0, 16).replace('T', ' ')} UTC. Open it here: ${env.PUBLIC_WEB_URL}/requests`, template: 'request.due', dedupeKey: `req:${r.id}:${u.id}:${h}`, sendAt, orgId: a.orgId, subjectId: r.id });
    }
    return this.requestView(a, r);
  }
  private async requestView(a: Actor, r: Prisma.RecordRequestGetPayload<object>) {
    const scope = r.scope as { premisesId?: string; from?: string; to?: string; eids?: string[] };
    const matching = await this.db.tagRecord.count({ where: this.where(a, scope) });
    let missingEids: string[] = [];
    if (scope.eids?.length) { const have = new Set((await this.db.tagRecord.findMany({ where: this.where(a, { eids: scope.eids }), select: { eid: true } })).map((x) => x.eid)); missingEids = scope.eids.filter((e) => !have.has(e)); }
    return { ...r, matching, missingEids, hoursLeft: Math.round((r.dueAt.getTime() - Date.now()) / 360_000) / 10, overdue: r.status === 'open' && r.dueAt < new Date() };
  }
  async requests(a: Actor) { return Promise.all((await this.db.recordRequest.findMany({ where: { orgId: a.orgId! }, orderBy: [{ status: 'asc' }, { dueAt: 'asc' }], take: 100 })).map((r) => this.requestView(a, r))); }
  private async findRequest(a: Actor, id: string) { const r = await this.db.recordRequest.findFirst({ where: { id, orgId: a.orgId! } }); if (!r) throw new NotFoundException('Request not found'); return r; }
  async requestFile(a: Actor, id: string, format: string) {
    const r = await this.findRequest(a, id);
    const rows = await this.db.tagRecord.findMany({ where: this.where(a, r.scope as any), include, orderBy: { appliedAt: 'asc' } });
    const out = await this.render(rows, format, (await this.clinic(a)).name, 'Records for animal health officials', `Requested by ${r.agency} on ${r.receivedAt.toISOString().slice(0, 10)}`);
    await this.audit.log(a, 'request.file', 'RecordRequest', id, { format, count: rows.length, sha256: sha256(out.data) });
    return { ...out, name: `records-request.${out.ext}` };
  }
  async answerRequest(a: Actor, id: string) {
    const r = await this.findRequest(a, id);
    if (r.status !== 'open') throw new ConflictException('This request is already answered');
    const rows = await this.db.tagRecord.findMany({ where: this.where(a, r.scope as any), include, orderBy: { appliedAt: 'asc' } });
    const u = await this.db.$transaction(async (tx) => {
      await tx.notification.deleteMany({ where: { subjectId: id, status: 'queued' } });
      const x = await tx.recordRequest.update({ where: { id }, data: { status: 'answered', respondedAt: new Date(), recordCount: rows.length, sha256: sha256(recordsCsv(rows)) } });
      await this.audit.log(a, 'request.answered', 'RecordRequest', id, { count: rows.length, onTime: x.respondedAt! <= x.dueAt }, tx);
      return x;
    });
    return this.requestView(a, u);
  }

  // Movements
  async addMovement(a: Actor, dto: MovementDto) {
    if (!isIsoDate(dto.movedOn)) throw new BadRequestException('Enter a real date');
    const ids = [...new Set(dto.recordIds)];
    const tags = await this.db.tagRecord.findMany({ where: { id: { in: ids }, orgId: a.orgId!, voidedAt: null }, include });
    if (tags.length !== ids.length) throw new BadRequestException('One or more tag records were not found');
    const { recordIds: _r, ...data } = dto;
    const m = await this.db.$transaction(async (tx) => { const x = await tx.movement.create({ data: { ...data, orgId: a.orgId!, tags: { create: ids.map((recordId) => ({ recordId })) } } }); await this.audit.log(a, 'movement.created', 'Movement', x.id, { count: ids.length }, tx); return x; });
    const warnings = [...tags.filter((t) => !this.view(t).official).map((t) => `${t.eid} is not an official US ID`), ...(dto.destState !== 'NE' && !dto.cviNumber ? ['Add the certificate (CVI) number, or check that this move is exempt'] : [])];
    return { ...m, count: ids.length, warnings };
  }
  movements(a: Actor) { return this.db.movement.findMany({ where: { orgId: a.orgId! }, orderBy: { movedOn: 'desc' }, take: 200, include: { _count: { select: { tags: true } } } }); }

  async dashboard(a: Actor) {
    const live = { orgId: a.orgId!, voidedAt: null };
    const since = new Date(); since.setUTCMonth(since.getUTCMonth() - 11, 1); since.setUTCHours(0, 0, 0, 0);
    const [total, byVet, monthly, recent, open] = await Promise.all([this.db.tagRecord.count({ where: live }), this.db.tagRecord.groupBy({ by: ['vetId'], where: live, _count: true }),
      this.db.$queryRaw<{ month: string; count: number }[]>`SELECT to_char("appliedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Chicago', 'YYYY-MM') AS month, count(*)::int AS count FROM "TagRecord" WHERE "orgId" = ${a.orgId}::uuid AND "voidedAt" IS NULL AND "appliedAt" >= ${since.toISOString().slice(0, -1)}::timestamp GROUP BY 1 ORDER BY 1`,
      this.db.tagRecord.findMany({ where: live, select: { id: true, eid: true, premisesId: true, breed: true, sex: true, ageValue: true, dob: true, replacesId: true, replaceNote: true, appliedAt: true }, orderBy: { appliedAt: 'desc' }, take: 5000 }), this.requests(a)]);
    const names = new Map((await this.db.user.findMany({ where: { orgId: a.orgId! }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
    const gaps: Record<string, number> = {}; let complete = 0;
    for (const r of recent) { const g = recordGaps(r); if (!g.length) complete++; for (const k of g) gaps[k] = (gaps[k] ?? 0) + 1; }
    return { total, monthly, byVet: byVet.map((v) => ({ name: names.get(v.vetId) ?? 'Unknown', count: v._count })), gaps, completePercent: recent.length ? Math.round((complete / recent.length) * 100) : null, openRequests: open.filter((r) => r.status === 'open'), retentionYears: RETENTION_YEARS };
  }
}

const nextDay = (d: string) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
/** Midnight in US Central on a calendar day. */
export function central(d: string) { const g = new Date(`${d}T00:00:00Z`); const l = new Date(`${new Date(g.getTime() + 6 * 3_600_000).toLocaleString('en-US', { timeZone: 'America/Chicago' })} UTC`); return new Date(g.getTime() + (g.getTime() + 6 * 3_600_000 - l.getTime())); }
/** Spreadsheets send 2026-05-01, 5/1/2026 or a full timestamp. A bare date means noon, so it never shifts a day. */
export function parseWhen(v: string) {
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v), day = us ? `${us[3]}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}` : v;
  if (/^\d{4}-\d{2}-\d{2}$/.test(day)) { if (!isIsoDate(day)) throw new BadRequestException('The applied date is not a real date'); return new Date(central(day).getTime() + 12 * 3_600_000).toISOString(); }
  const t = new Date(v); if (!/^\d{4}-/.test(v) || Number.isNaN(t.getTime())) throw new BadRequestException('Use a date like 2026-05-01');
  return t.toISOString();
}
