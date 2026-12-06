import { Module } from '@nestjs/common';
import { MailService } from './mail.service';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OutboundEmail } from './entities/outbound-email.entity';
import { MailQueueService } from './mail-queue.service';

@Module({ imports: [TypeOrmModule.forFeature([OutboundEmail])], providers: [MailService, MailQueueService], exports: [MailService, MailQueueService] })
export class MailModule {}
