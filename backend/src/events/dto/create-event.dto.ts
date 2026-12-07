import { IsString, IsNumber, IsInt, Max, IsOptional, IsArray, IsBoolean, IsUUID, IsUrl, IsObject, MaxLength, ValidateIf, ValidateNested, Min } from 'class-validator';
import { Type } from 'class-transformer';

class SpeakerDto {
  @IsString()
  name: string;

  @IsString()
  role: string;

  @IsOptional()
  @IsString()
  photo_url?: string;
}

export class CreateEventDto {
  @IsUUID()
  event_type_id: string;

  @IsString()
  title: string;

  @IsString()
  description: string;

  @IsString()
  date: string;

  @IsString()
  time: string;

  @IsString()
  venue: string;

  @IsNumber()
  @Min(1)
  max_capacity: number;

  @IsOptional()
  @IsString()
  map_location?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SpeakerDto)
  speakers?: SpeakerDto[];

  @IsOptional()
  @IsString()
  special_instructions?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsBoolean()
  allow_exceptions?: boolean;

  @IsOptional()
  @IsBoolean()
  is_online?: boolean;

  @IsOptional()
  @IsBoolean()
  allow_team_registration?: boolean;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tracks?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  slots?: string[];

  @IsOptional()
  acknowledgement_deadline?: Date;

  @IsOptional()
  @IsBoolean()
  acknowledgement_locked?: boolean;

  // Google Cloud credits email. https only; null or '' clears the value.
  @IsOptional()
  @IsBoolean()
  credits_enabled?: boolean;

  @ValidateIf((_o, v) => v !== undefined && v !== null && v !== '')
  @IsUrl({ protocols: ['https'], require_protocol: true })
  credits_claim_url?: string | null;

  @ValidateIf((_o, v) => v !== undefined && v !== null && v !== '')
  @IsUrl({ protocols: ['https'], require_protocol: true })
  credits_video_url?: string | null;

  // Online meeting. https only; null or '' clears the link.
  @ValidateIf((_o, v) => v !== undefined && v !== null && v !== '')
  @IsUrl({ protocols: ['https'], require_protocol: true })
  meeting_url?: string | null;

  @IsOptional()
  @IsString()
  meeting_details?: string | null;

  @IsOptional()
  @IsBoolean()
  meeting_reminder_enabled?: boolean;

  // null / '' = use the global email theme.
  @IsOptional()
  @IsString()
  email_theme?: string | null;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(240)
  meeting_reminder_minutes?: number;

  // Public registration form, per event. null / '' = the default.
  @IsOptional()
  @IsString()
  @MaxLength(200)
  motivation_label?: string | null;

  @IsOptional()
  @IsString()
  form_theme?: string | null;

  // Extra single-choice registration questions; validated in assessments/assessment.util.
  @IsOptional()
  @IsArray()
  extra_questions?: any;

  // Hiring assessment definition; validated in assessments/assessment.util.
  @IsOptional()
  @IsObject()
  assessment?: any;
}
