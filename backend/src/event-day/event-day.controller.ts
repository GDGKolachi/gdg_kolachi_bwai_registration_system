/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument -- untyped request user */
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Can } from '../auth/decorators/can.decorator';
import { EventDayService, MAX_ANNOUNCEMENT_LENGTH } from './event-day.service';

class AgendaDto {
  /** Checked item by item in normalizeAgenda. */
  @IsArray()
  items: unknown[];
}

class AnnouncementDto {
  @IsOptional()
  @IsString()
  @MaxLength(MAX_ANNOUNCEMENT_LENGTH)
  body?: string;

  @IsOptional()
  @IsBoolean()
  pinned?: boolean;
}

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Can('events.manage')
export class EventDayController {
  constructor(private readonly eventDay: EventDayService) {}

  @Can('events.manage', 'communications.send', 'checkin.scan')
  @Get('events/:id/agenda')
  agenda(@Param('id', ParseUUIDPipe) id: string) {
    return this.eventDay.agenda(id);
  }

  @Can('events.manage')
  @Put('events/:id/agenda')
  setAgenda(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AgendaDto) {
    return this.eventDay.setAgenda(id, dto.items);
  }

  @Can('events.manage', 'communications.send')
  @Get('events/:id/announcements')
  announcements(@Param('id', ParseUUIDPipe) id: string) {
    return this.eventDay.announcements(id);
  }

  @Can('events.manage', 'communications.send')
  @Post('events/:id/announcements')
  announce(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AnnouncementDto,
    @Req() req: any,
  ) {
    return this.eventDay.announce(
      id,
      { body: dto.body ?? '', pinned: dto.pinned },
      req.user.id,
    );
  }

  @Can('events.manage', 'communications.send')
  @Patch('announcements/:id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AnnouncementDto) {
    return this.eventDay.updateAnnouncement(id, dto);
  }

  @Can('events.manage', 'communications.send')
  @Post('announcements/:id/archive')
  @HttpCode(200)
  archive(@Param('id', ParseUUIDPipe) id: string) {
    return this.eventDay.archiveAnnouncement(id);
  }

  @Can('events.manage', 'communications.send')
  @Post('announcements/:id/restore')
  @HttpCode(200)
  restore(@Param('id', ParseUUIDPipe) id: string) {
    return this.eventDay.restoreAnnouncement(id);
  }
}
