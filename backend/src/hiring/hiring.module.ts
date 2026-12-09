import { Module } from '@nestjs/common';
import { HiringController } from './hiring.controller';
import { HiringService } from './hiring.service';

/** The candidates sheet for hiring partners and organizers. */
@Module({
  controllers: [HiringController],
  providers: [HiringService],
})
export class HiringModule {}
