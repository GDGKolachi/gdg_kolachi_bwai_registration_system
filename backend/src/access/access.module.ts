import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Admin } from '../entities/admin.entity';
import { Event } from '../entities/event.entity';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

/** Admin accounts and their access rules (permissions, event scope, expiry). */
@Module({
  imports: [TypeOrmModule.forFeature([Admin, Event])],
  controllers: [UsersController],
  providers: [UsersService],
})
export class AccessModule {}
