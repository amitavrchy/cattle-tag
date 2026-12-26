import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsISO8601, IsLatitude, IsLongitude, IsNumber, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';

const D = /^\d{4}-\d{2}-\d{2}$/;
export class TagFieldsDto {
  @IsString() @MaxLength(40) eid: string;
  /** Required for staff. A vet's own records always carry that vet. */
  @IsOptional() @IsUUID() vetId?: string;
  @IsOptional() @IsUUID() premisesId?: string | null;
  @IsISO8601({ strict: true }) appliedAt: string;
  @IsOptional() @IsString() @MaxLength(30) visualId?: string | null;
  @IsOptional() @IsString() @MaxLength(40) breed?: string | null;
  /** VET-CVI codes: M, F, S (spayed), N (neutered), X (unknown). */
  @IsOptional() @IsIn(['M', 'F', 'S', 'N', 'X']) sex?: string | null;
  @IsOptional() @IsInt() @Min(1) @Max(600) ageValue?: number | null;
  @IsOptional() @IsIn(['D', 'W', 'M', 'Y']) ageUnit?: string | null;
  @IsOptional() @Matches(D) dob?: string | null;
  @IsOptional() @IsString() @MaxLength(200) description?: string | null;
  @IsOptional() @IsIn(['interstate', 'sale', 'show', 'import', 'replacement', 'herd_record', 'other']) reason?: string | null;
  @IsOptional() @IsString() @MaxLength(20) replacesId?: string | null;
  @IsOptional() @IsString() @MaxLength(200) replaceNote?: string | null;
  @IsOptional() @IsLatitude() latitude?: number | null;
  @IsOptional() @IsLongitude() longitude?: number | null;
}
export class PushItemDto {
  @IsUUID() id: string;
  /** 0 for a record made on the phone, otherwise the server version the edit started from. */
  @IsInt() @Min(0) baseVersion: number;
  @ValidateNested() @Type(() => TagFieldsDto) fields: TagFieldsDto;
}
export class PushDto { @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => PushItemDto) items: PushItemDto[]; }
export class UpdateTagDto { @IsInt() @Min(1) baseVersion: number; @ValidateNested() @Type(() => TagFieldsDto) fields: TagFieldsDto; }
export class VoidDto { @IsString() @Length(3, 200) reason: string; }
export class PremisesDto {
  @Matches(/^[A-Za-z0-9]{6,8}$/, { message: 'Premises IDs have 6 to 8 letters and digits' }) code: string;
  @IsString() @Length(1, 120) name: string;
  @IsString() @Length(1, 120) ownerName: string;
  @IsOptional() @IsString() @MaxLength(200) address?: string;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
}
export class TagQueryDto {
  @IsOptional() @IsString() @MaxLength(60) search?: string;
  @IsOptional() @IsUUID() premisesId?: string;
  @IsOptional() @IsUUID() vetId?: string;
  @IsOptional() @Matches(D) from?: string;
  @IsOptional() @Matches(D) to?: string;
  @IsOptional() @IsIn(['csv', 'vet-cvi', 'pdf']) format?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
}
export class RequestDto {
  @IsString() @Length(2, 120) agency: string;
  @IsOptional() @IsString() @MaxLength(160) contact?: string;
  @IsISO8601({ strict: true }) receivedAt: string;
  @IsOptional() @IsUUID() premisesId?: string;
  @IsOptional() @Matches(D) from?: string;
  @IsOptional() @Matches(D) to?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(2000) @IsString({ each: true }) eids?: string[];
}
export class MovementDto {
  @Matches(D) movedOn: string;
  @IsIn(['sale', 'show', 'breeding', 'feeding', 'slaughter', 'return', 'other']) purpose: string;
  @IsString() @Length(2, 200) origin: string;
  @IsString() @Length(2, 200) destination: string;
  @Matches(/^[A-Z]{2}$/, { message: 'Use the two-letter state code' }) destState: string;
  @IsOptional() @IsString() @MaxLength(60) cviNumber?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(2000) @IsUUID('4', { each: true }) recordIds: string[];
}
export class VetProfileDto { @IsOptional() @IsString() @MaxLength(40) licenseNumber?: string; @IsOptional() @IsString() @MaxLength(40) accreditation?: string; }
export class PullQueryDto { @Type(() => Number) @IsNumber() @Min(0) since: number; }
