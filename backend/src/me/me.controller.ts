import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsEmail, IsOptional, Matches, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { ORGANIZER_ROLES } from '../common/enums/admin-role.enum';
import { MeService } from './me.service';

class RequestLinkDto {
  @IsEmail()
  @MaxLength(320)
  email: string;
}

class StationScanDto {
  /** Generated per scan by the page; a retry with the same id returns the first result. */
  @IsOptional()
  @Matches(/^[A-Za-z0-9_-]{8,64}$/)
  client_scan_id?: string;
}

// Many attendees open their page at the same moment, often behind one venue
// or campus IP, so reads are generous. Link requests send email, so they are not.
const READ_LIMIT = { default: { ttl: 60000, limit: 600 } };
const SCAN_LIMIT = { default: { ttl: 60000, limit: 300 } };
const LINK_LIMIT = { default: { ttl: 60000, limit: 20 } };

/** Attendee-facing: the personal My Event page and booth self-scan. */
@Controller('public')
export class MePublicController {
  constructor(private readonly me: MeService) {}

  @Post('me/request-link')
  @HttpCode(200)
  @Throttle(LINK_LIMIT)
  requestLink(@Body() dto: RequestLinkDto) {
    return this.me.requestLink(dto.email);
  }

  @Get('me/:token')
  @Throttle(READ_LIMIT)
  view(@Param('token') token: string) {
    return this.me.view(token);
  }

  @Get('stations/:code')
  @Throttle(READ_LIMIT)
  station(@Param('code') code: string) {
    return this.me.station(code);
  }

  @Post('me/:token/stations/:code/scan')
  @HttpCode(200)
  @Throttle(SCAN_LIMIT)
  scan(
    @Param('token') token: string,
    @Param('code') code: string,
    @Body() dto: StationScanDto,
  ) {
    return this.me.scanStation(token, code, dto.client_scan_id);
  }
}

/** Organizer tools: copy an attendee's link, print a booth's station QR. */
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...ORGANIZER_ROLES)
export class MeAdminController {
  constructor(private readonly me: MeService) {}

  @Get('attendees/:id/my-event-link')
  link(@Param('id', ParseUUIDPipe) id: string) {
    return this.me.adminLink(id);
  }

  @Get('qr-actions/:id/station')
  station(@Param('id', ParseUUIDPipe) id: string) {
    return this.me.adminStation(id);
  }
}
