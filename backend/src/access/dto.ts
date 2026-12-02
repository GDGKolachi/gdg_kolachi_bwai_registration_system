import {
  IsArray,
  IsDateString,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { ADMIN_ROLES } from '../common/enums/admin-role.enum';
import { PERMISSIONS } from '../common/permissions';

class AccessFields {
  @IsOptional()
  @IsIn(ADMIN_ROLES)
  role?: string;

  /** null or omitted = the role's preset. */
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsArray()
  @IsIn(PERMISSIONS as unknown as string[], { each: true })
  permissions?: string[] | null;

  /** null or [] = every event. */
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsArray()
  @IsUUID('all', { each: true })
  event_ids?: string[] | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsDateString()
  access_expires_at?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(300)
  access_note?: string | null;
}

export class CreateAdminUserDto extends AccessFields {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @IsEmail()
  email: string;

  @IsString()
  @MinLength(8)
  @MaxLength(200)
  password: string;
}

export class UpdateAdminUserDto extends AccessFields {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(200)
  password?: string;
}
