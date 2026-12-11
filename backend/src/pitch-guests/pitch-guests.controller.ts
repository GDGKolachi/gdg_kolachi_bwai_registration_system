/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- untyped request user */
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsString, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Can } from '../auth/decorators/can.decorator';
import { PitchGuestsService } from './pitch-guests.service';

export class ReplacePitchGuestsDto {
  @IsString()
  @MaxLength(200_000)
  text: string;
}

/**
 * DevFest pitch-team entrance list. Anyone who can scan at check-in can read
 * and tick it; only organizers can replace the list. POST, not PUT: the API's
 * CORS policy allows no PUT.
 */
@Controller('admin/pitch-guests')
@UseGuards(JwtAuthGuard, RolesGuard)
export class PitchGuestsController {
  constructor(private readonly guests: PitchGuestsService) {}

  @Get()
  @Can('checkin.scan')
  list() {
    return this.guests.list();
  }

  @Post(':id/arrive')
  @Can('checkin.scan')
  arrive(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.guests.arrive(id, { id: req.user.id, name: req.user.name });
  }

  @Post(':id/undo')
  @Can('checkin.scan')
  undo(@Param('id', ParseUUIDPipe) id: string) {
    return this.guests.undo(id);
  }

  @Post('replace')
  @Can('registrations.manage')
  replace(@Body() dto: ReplacePitchGuestsDto) {
    return this.guests.replace(dto.text);
  }
}
