import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
} from 'class-validator';
import { POOL_STATES } from './profiles.util';

export class AddNoteDto {
  @IsString()
  @Length(1, 4000)
  body: string;

  @IsOptional()
  @IsUUID()
  event_id?: string;
}

export class CreatePoolDto {
  @IsString()
  @Length(1, 80)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;
}

export class UpdatePoolDto {
  @IsOptional()
  @IsString()
  @Length(1, 80)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @IsBoolean()
  archived?: boolean;
}

export class SetMembershipDto {
  @IsIn(POOL_STATES)
  state: string;

  @IsString()
  @Length(3, 1000)
  reason: string;
}
