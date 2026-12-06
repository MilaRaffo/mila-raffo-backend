import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { ClaimsController } from './claims.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Claim } from './entities/claim.entity';

@Module({ imports: [MailModule, TypeOrmModule.forFeature([Claim])], controllers: [ClaimsController] })
export class ClaimsModule {}
