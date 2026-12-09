import {
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { HIRING_DECISIONS, MAX_HIRING_NOTE_LENGTH } from './hiring.util';

/** Either field may be sent alone; the one left out keeps its value. */
export class HiringReviewDto {
  @IsOptional()
  @IsIn(HIRING_DECISIONS as unknown as string[])
  decision?: string;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_HIRING_NOTE_LENGTH)
  note?: string;
}

export class HiringScoringDto {
  /**
   * question id -> option label -> points. null goes back to the event's
   * scoring. The values are checked against the event's questions in
   * normalizeScoring.
   */
  @ValidateIf((_, v) => v !== null)
  @IsObject()
  points: Record<string, Record<string, number>> | null;
}
