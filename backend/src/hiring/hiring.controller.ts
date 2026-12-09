/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument -- untyped request user */
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Can } from '../auth/decorators/can.decorator';
import { HiringReviewDto, HiringScoringDto } from './dto';
import { HiringService } from './hiring.service';

/** The candidates sheet. Every route is limited to the account's events. */
@Controller('admin/hiring')
@UseGuards(JwtAuthGuard, RolesGuard)
@Can('hiring.view')
export class HiringController {
  constructor(private readonly hiring: HiringService) {}

  @Get('events')
  events(@Req() req: any) {
    return this.hiring.events(req.user);
  }

  @Get('events/:eventId/candidates')
  candidates(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Req() req: any,
  ) {
    return this.hiring.candidates(eventId, req.user);
  }

  /** The reviewer's own points for this event; `points: null` resets them. */
  @Patch('events/:eventId/scoring')
  scoring(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: HiringScoringDto,
    @Req() req: any,
  ) {
    return this.hiring.setScoring(eventId, req.user, dto.points);
  }

  /** PATCH, not PUT: the API's CORS policy (main.ts) allows no PUT. */
  @Patch('candidates/:id/review')
  review(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: HiringReviewDto,
    @Req() req: any,
  ) {
    return this.hiring.review(id, req.user, dto);
  }
}
