import { Module } from '@nestjs/common';
import { PitchGuestsController } from './pitch-guests.controller';
import { PitchGuestsService } from './pitch-guests.service';

/** One-off DevFest 2026 entrance list for buildathon pitch teams. */
@Module({
  controllers: [PitchGuestsController],
  providers: [PitchGuestsService],
})
export class PitchGuestsModule {}
