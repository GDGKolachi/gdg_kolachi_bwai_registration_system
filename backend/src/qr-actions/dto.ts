import {
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { QR_ACTION_STATES, QR_ACTION_TYPES } from './qr-actions.constants';

export class CreateQrActionDto {
  @IsString()
  @Length(1, 120)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsIn(QR_ACTION_TYPES)
  type: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100000)
  points?: number;

  /** Validated and defaulted by normalizeRules. */
  @IsOptional()
  @IsObject()
  rules?: Record<string, unknown>;

  /** Questions of a `form` action; validated by normalizeForm. */
  @IsOptional()
  @IsObject()
  form?: Record<string, unknown>;
}

export class UpdateQrActionDto {
  @IsOptional()
  @IsString()
  @Length(1, 120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsIn(QR_ACTION_TYPES)
  type?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100000)
  points?: number;

  @IsOptional()
  @IsObject()
  rules?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  form?: Record<string, unknown>;
}

export class SetQrActionStateDto {
  @IsIn(QR_ACTION_STATES)
  state: string;
}

export class ScanQrActionDto {
  @IsString()
  @MaxLength(4000)
  qr_data: string;

  /** Generated per scan by the scanner app; a retry with the same id returns the first result. */
  @IsOptional()
  @Matches(/^[A-Za-z0-9_-]{8,64}$/)
  client_scan_id?: string;
}

export class VoidScanDto {
  @IsString()
  @Length(3, 500)
  reason: string;
}

export class ScanLookupDto {
  @IsString()
  @MaxLength(4000)
  qr_data: string;
}
