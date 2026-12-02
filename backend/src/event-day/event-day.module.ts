import { Module } from '@nestjs/common';
import { EventDayController } from './event-day.controller';
import { EventDayService } from './event-day.service';

/** Agenda and announcements for event day (attendee page and admin editor). */
@Module({
  controllers: [EventDayController],
  providers: [EventDayService],
  exports: [EventDayService],
})
export class EventDayModule {}
