import { BadRequestException, Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { AuditService } from '../platform/audit.service';
import { Actor, CurrentUser, Public, Roles } from '../platform/context';
import { PrismaService } from '../platform/prisma.service';
import { parseEid } from '../rules/eid';
import { MovementDto, PremisesDto, PullQueryDto, PushDto, RequestDto, TagFieldsDto, TagQueryDto, UpdateTagDto, VetProfileDto, VoidDto } from './tags.dto';
import { TagsService } from './tags.service';

const send = (res: Response, f: { data: Buffer; mime: string; name: string }) => res.set({ 'Content-Type': f.mime, 'Content-Disposition': `attachment; filename="${f.name}"`, 'Cache-Control': 'no-store' }).send(f.data);

@Controller('v1')
@Roles('CLINIC_ADMIN', 'VET', 'STAFF')
export class TagsController {
  constructor(private tags: TagsService, private db: PrismaService, private audit: AuditService) {}
  @Public() @Get('eid/:value') check(@Param('value') v: string) { return parseEid(v.slice(0, 60)); }

  @HttpCode(200) @Post('sync/push') push(@CurrentUser() u: Actor, @Body() dto: PushDto) { return this.tags.push(u, dto.items); }
  @Get('sync/pull') pull(@CurrentUser() u: Actor, @Query() q: PullQueryDto) { return this.tags.pull(u, q.since); }

  @Get('dashboard') dashboard(@CurrentUser() u: Actor) { return this.tags.dashboard(u); }
  @Get('tags') list(@CurrentUser() u: Actor, @Query() q: TagQueryDto) { return this.tags.list(u, q); }
  @Post('tags') create(@CurrentUser() u: Actor, @Body() dto: TagFieldsDto) { return this.tags.create(u, dto); }
  @Get('tags/export') async export(@CurrentUser() u: Actor, @Query() q: TagQueryDto, @Res() res: Response) { send(res, await this.tags.export(u, q)); }
  @HttpCode(200) @Post('tags/import') @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024, files: 1 } }))
  import(@CurrentUser() u: Actor, @UploadedFile() file: Express.Multer.File, @Query('commit') commit?: string, @Query('vetId') vetId?: string) { if (!file) throw new BadRequestException('Choose a CSV file'); return this.tags.importCsv(u, file.buffer, commit === 'true', vetId); }
  @Get('tags/:id') get(@CurrentUser() u: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.tags.detail(u, id); }
  @Put('tags/:id') update(@CurrentUser() u: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTagDto) { return this.tags.update(u, id, dto.baseVersion, dto.fields); }
  @Roles('CLINIC_ADMIN', 'VET') @HttpCode(200) @Post('tags/:id/void') void(@CurrentUser() u: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: VoidDto) { return this.tags.void(u, id, dto.reason); }

  @Get('premises') premises(@CurrentUser() u: Actor) { return this.tags.premises(u); }
  @Post('premises') addPremises(@CurrentUser() u: Actor, @Body() dto: PremisesDto) { return this.tags.addPremises(u, dto); }

  @Get('requests') requests(@CurrentUser() u: Actor) { return this.tags.requests(u); }
  @Post('requests') addRequest(@CurrentUser() u: Actor, @Body() dto: RequestDto) { return this.tags.addRequest(u, dto); }
  @Get('requests/:id/file') async file(@CurrentUser() u: Actor, @Param('id', ParseUUIDPipe) id: string, @Query() q: TagQueryDto, @Res() res: Response) { send(res, await this.tags.requestFile(u, id, q.format ?? 'csv')); }
  @HttpCode(200) @Post('requests/:id/answer') answer(@CurrentUser() u: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.tags.answerRequest(u, id); }

  @Get('movements') movements(@CurrentUser() u: Actor) { return this.tags.movements(u); }
  @Post('movements') addMovement(@CurrentUser() u: Actor, @Body() dto: MovementDto) { return this.tags.addMovement(u, dto); }

  @Get('vets') vets(@CurrentUser() u: Actor) { return this.db.user.findMany({ where: { orgId: u.orgId!, role: { in: ['VET', 'CLINIC_ADMIN'] }, disabledAt: null }, select: { id: true, name: true, role: true, licenseNumber: true, accreditation: true }, orderBy: { name: 'asc' } }); }
  @Patch('vets/me') async profile(@CurrentUser() u: Actor, @Body() dto: VetProfileDto) { await this.audit.log(u, 'vet.profile_updated', 'User', u.id); return this.db.user.update({ where: { id: u.id }, data: dto, select: { id: true, name: true, licenseNumber: true, accreditation: true } }); }
  @Roles('CLINIC_ADMIN') @Get('audit') async log(@CurrentUser() u: Actor) {
    const rows = await this.db.auditLog.findMany({ where: { orgId: u.orgId! }, orderBy: { id: 'desc' }, take: 200 });
    const names = new Map((await this.db.user.findMany({ where: { orgId: u.orgId! }, select: { id: true, name: true } })).map((x) => [x.id, x.name]));
    return rows.map((r) => ({ ...r, id: String(r.id), actorName: r.actorId ? names.get(r.actorId) ?? 'Removed user' : 'System' }));
  }
}
