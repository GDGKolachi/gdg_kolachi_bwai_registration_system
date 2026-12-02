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
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { AdminRole, ORGANIZER_ROLES } from '../common/enums/admin-role.enum';
import { ProfilesService } from './profiles.service';
import {
  AddNoteDto,
  CreatePoolDto,
  SetMembershipDto,
  UpdatePoolDto,
} from './dto';

const toInt = (v?: string) => {
  const n = v ? parseInt(v, 10) : NaN;
  return Number.isFinite(n) ? n : undefined;
};

/**
 * Attendee directory, profiles, notes and talent pools. Organizers only:
 * volunteers see scan results, never profiles.
 */
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...ORGANIZER_ROLES)
export class ProfilesController {
  constructor(private readonly profiles: ProfilesService) {}

  @Get('attendees')
  directory(
    @Query('q') q?: string,
    @Query('pool_id') poolId?: string,
    @Query('min_attended') minAttended?: string,
    @Query('sort') sort?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.profiles.directory({
      q,
      poolId: poolId || undefined,
      minAttended: toInt(minAttended),
      sort,
      page: toInt(page),
      limit: toInt(limit),
    });
  }

  @Get('attendees/:id')
  profile(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.profiles.profile(id, req.user?.id ?? null);
  }

  @Post('attendees/:id/notes')
  addNote(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddNoteDto,
    @Req() req: any,
  ) {
    return this.profiles.addNote(
      id,
      dto.body,
      dto.event_id ?? null,
      req.user.id,
    );
  }

  @Roles(AdminRole.SUPER_ADMIN)
  @Get('attendees/:id/views')
  views(@Param('id', ParseUUIDPipe) id: string) {
    return this.profiles.views(id);
  }

  @Get('talent-pools')
  pools(@Query('include_archived') includeArchived?: string) {
    return this.profiles.listPools(includeArchived === 'true');
  }

  @Post('talent-pools')
  createPool(@Body() dto: CreatePoolDto, @Req() req: any) {
    return this.profiles.createPool(dto.name, dto.description, req.user.id);
  }

  @Patch('talent-pools/:id')
  updatePool(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePoolDto,
  ) {
    return this.profiles.updatePool(id, dto);
  }

  @Get('talent-pools/:id/members')
  members(@Param('id', ParseUUIDPipe) id: string) {
    return this.profiles.poolMembers(id);
  }

  /** POST, not PUT: the API's CORS policy (main.ts) allows no PUT. Idempotent per state. */
  @Post('talent-pools/:poolId/members/:attendeeId')
  @HttpCode(200)
  setMembership(
    @Param('poolId', ParseUUIDPipe) poolId: string,
    @Param('attendeeId', ParseUUIDPipe) attendeeId: string,
    @Body() dto: SetMembershipDto,
    @Req() req: any,
  ) {
    return this.profiles.setMembership(
      poolId,
      attendeeId,
      dto.state,
      dto.reason,
      req.user.id,
    );
  }
}
