/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument -- untyped request user */
import {
  Body,
  Controller,
  Delete,
  Get,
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
import { Can } from '../auth/decorators/can.decorator';
import { UsersService } from './users.service';
import { CreateAdminUserDto, UpdateAdminUserDto } from './dto';

@Controller('admin/users')
@UseGuards(JwtAuthGuard, RolesGuard)
@Can('users.manage')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list() {
    return this.users.list();
  }

  @Get(':id/activity')
  activity(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('limit') limit?: string,
  ) {
    return this.users.activity(id, limit ? parseInt(limit, 10) || 60 : 60);
  }

  @Post()
  create(@Body() dto: CreateAdminUserDto, @Req() req: any) {
    return this.users.create(dto, req.user.id);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAdminUserDto,
    @Req() req: any,
  ) {
    return this.users.update(id, dto, req.user.id);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.users.remove(id, req.user.id);
  }
}
