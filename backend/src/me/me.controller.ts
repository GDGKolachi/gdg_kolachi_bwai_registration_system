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
import {
  IsEmail,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Can } from '../auth/decorators/can.decorator';
import { MeService } from './me.service';

class EmailDto {
  @IsEmail()
  @MaxLength(320)
  email: string;
}

class LoginDto {
  @IsEmail()
  @MaxLength(320)
  email: string;

  @IsString()
  @MaxLength(200)
  password: string;
}

class SetPasswordDto {
  /** Length and content are checked in MeService (plain-words errors). */
  @IsString()
  @MaxLength(200)
  password: string;

  /** Needed when changing an existing password. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  current_password?: string;
}

class ResetPasswordDto {
  @IsString()
  @MaxLength(200)
  token: string;

  @IsString()
  @MaxLength(200)
  password: string;
}

class StationScanDto {
  /** Generated per scan by the page; a retry with the same id returns the first result. */
  @IsOptional()
  @Matches(/^[A-Za-z0-9_-]{8,64}$/)
  client_scan_id?: string;

  /** Form stations: answers by question id, checked against the form. */
  @IsOptional()
  @IsObject()
  answers?: Record<string, unknown>;
}

class FormAnswersDto {
  @IsObject()
  answers: Record<string, unknown>;
}

// Many attendees open their page at the same moment, often behind one venue
// or campus IP, so reads are generous. Link requests send email, so they are not.
const READ_LIMIT = { default: { ttl: 60000, limit: 600 } };
const SCAN_LIMIT = { default: { ttl: 60000, limit: 300 } };
const LINK_LIMIT = { default: { ttl: 60000, limit: 20 } };
// Password guesses: a few per minute per IP is plenty for a real person.
const LOGIN_LIMIT = { default: { ttl: 60000, limit: 10 } };

/** Attendee-facing: the personal My Event page and booth self-scan. */
@Controller('public')
export class MePublicController {
  constructor(private readonly me: MeService) {}

  @Post('me/login')
  @HttpCode(200)
  @Throttle(LOGIN_LIMIT)
  login(@Body() dto: LoginDto) {
    return this.me.login(dto.email, dto.password);
  }

  @Post('me/forgot-password')
  @HttpCode(200)
  @Throttle(LINK_LIMIT)
  forgotPassword(@Body() dto: EmailDto) {
    return this.me.forgotPassword(dto.email);
  }

  @Post('me/reset-password')
  @HttpCode(200)
  @Throttle(LOGIN_LIMIT)
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.me.resetPassword(dto.token, dto.password);
  }

  @Post('me/:token/password')
  @HttpCode(200)
  @Throttle(LOGIN_LIMIT)
  setPassword(@Param('token') token: string, @Body() dto: SetPasswordDto) {
    return this.me.setPassword(token, dto.password, dto.current_password);
  }

  @Post('me/:token/onboarded')
  @HttpCode(200)
  @Throttle(READ_LIMIT)
  onboarded(@Param('token') token: string) {
    return this.me.markOnboarded(token);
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
    return this.me.scanStation(token, code, dto.client_scan_id, dto.answers);
  }

  /** Form stations: the attendee's own earlier answers, to view or edit. */
  @Get('me/:token/stations/:code/responses')
  @Throttle(READ_LIMIT)
  stationResponses(@Param('token') token: string, @Param('code') code: string) {
    return this.me.stationResponses(token, code);
  }

  /** Changes answers to a form that allows it (POST: CORS allows no PUT). */
  @Post('me/:token/responses/:id')
  @HttpCode(200)
  @Throttle(SCAN_LIMIT)
  updateResponse(
    @Param('token') token: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: FormAnswersDto,
  ) {
    return this.me.updateResponse(token, id, dto.answers);
  }
}

/** Organizer tools: copy an attendee's link, print a booth's station QR. */
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Can('qr_actions.manage')
export class MeAdminController {
  constructor(private readonly me: MeService) {}

  @Can('attendees.view')
  @Get('attendees/:id/my-event-link')
  link(@Param('id', ParseUUIDPipe) id: string) {
    return this.me.adminLink(id);
  }

  @Can('communications.send')
  @Post('attendees/:id/my-event-link/send')
  @HttpCode(200)
  sendLink(@Param('id', ParseUUIDPipe) id: string) {
    return this.me.adminSendLink(id);
  }

  @Can('qr_actions.manage')
  @Get('qr-actions/:id/station')
  station(@Param('id', ParseUUIDPipe) id: string) {
    return this.me.adminStation(id);
  }
}
