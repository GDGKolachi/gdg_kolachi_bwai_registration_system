import { IsString, IsEmail, IsOptional, IsUUID, IsIn, IsArray, IsObject, Matches } from 'class-validator';

export class CreateRegistrationDto {
  @IsString()
  name: string;

  @IsEmail()
  email: string;

  @Matches(/^(\+?92[\s-]?|0)3\d{2}[\s-]?\d{7}$/, {
    message: 'Please provide a valid Pakistani phone number (e.g. 03XX-XXXXXXX)',
  })
  phone: string;

  @IsString()
  university_org: string;

  @IsOptional()
  @IsString()
  github?: string;

  @IsString()
  linkedin: string;

  // Online events don't ask for it; the service requires it for in-person ones.
  @IsOptional()
  @Matches(/^\d{5}-?\d{7}-?\d{1}$/, {
    message: 'CNIC must be 13 digits in format XXXXX-XXXXXXX-X',
  })
  cnic?: string;

  @IsString()
  @IsIn(['Male', 'Female', 'Non-Binary', 'Prefer not to say'], {
    message: 'Gender must be one of: Male, Female, Non-Binary, Prefer not to say',
  })
  gender: string;

  // Required for Workshop/Talks/Community Lounge and validated in the service
  // against DEFAULT_ROLES. Hackathons have no role dropdown — they send
  // `primary_skill` instead, which the service stores in its place.
  @IsOptional()
  @IsString()
  best_describes_you: string;

  // Hackathon only — must be one of `skills`. Drives the team-formation bucket.
  @IsOptional()
  @IsString()
  primary_skill?: string;

  @IsUUID()
  event_id: string;

  @IsOptional()
  @IsString()
  motivation?: string;

  // Hackathon only — validated in service.
  @IsOptional()
  @IsString()
  domain?: string;

  // Community Lounge only — validated against event.tracks in service.
  @IsOptional()
  @IsString()
  track?: string;

  // Community Lounge only — validated against event.slots in service.
  @IsOptional()
  @IsString()
  slot?: string;

  // Optional referral — name of the ambassador who referred the attendee.
  @IsOptional()
  @IsString()
  ambassador?: string;

  // Hackathon shortlisting answers — validated in service against the
  // option lists in common/constants/hackathon.constants.
  @IsOptional()
  @IsString()
  years_experience?: string;

  @IsOptional()
  @IsString()
  prior_hackathons?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  skills?: string[];

  @IsOptional()
  @IsString()
  ai_experience?: string;

  @IsOptional()
  @IsString()
  portfolio_url?: string;

  @IsOptional()
  @IsString()
  best_project?: string;

  // Answers to the event's extra questions: { [questionId]: chosenOption }.
  // Required when the event defines any; checked in the service.
  @IsOptional()
  @IsObject()
  extra_answers?: Record<string, string>;

  // Opt-in hiring assessment, only when the event has one enabled:
  // { answers: { [questionId]: string }, consent: true }. Validated and
  // scored in the service against the event's own questions.
  @IsOptional()
  @IsObject()
  assessment?: { answers?: Record<string, string>; consent?: boolean };
}
