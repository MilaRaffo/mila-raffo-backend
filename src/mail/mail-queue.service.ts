import { Injectable } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, LessThanOrEqual, Repository } from 'typeorm';
import { OutboundEmail } from './entities/outbound-email.entity';
import { MailService } from './mail.service';
import { type EmailContent, serializeEmail } from './email-content';

@Injectable()
export class MailQueueService {
  private processing = false;
  constructor(
    @InjectRepository(OutboundEmail) private readonly emails: Repository<OutboundEmail>,
    private readonly mail: MailService,
  ) {}

  async enqueue(key: string, recipient: string, subject: string, content: EmailContent, manager?: EntityManager) {
    const repo = manager?.getRepository(OutboundEmail) ?? this.emails;
    await repo.createQueryBuilder().insert().values({ key, recipient, subject, body: serializeEmail(content) })
      .orIgnore().execute();
  }

  @Interval(30000)
  async processPending() {
    if (this.processing) return;
    this.processing = true;
    try {
    await this.emails.update(
      { status: 'sending', nextAttemptAt: LessThanOrEqual(new Date()) },
      { status: 'pending' },
    );
    const pending = await this.emails.find({
      where: { status: 'pending', nextAttemptAt: LessThanOrEqual(new Date()) },
      order: { createdAt: 'ASC' },
      take: 20,
    });

    for (const email of pending) {
      const claim = await this.emails.update({ id: email.id, status: 'pending' }, { status: 'sending', nextAttemptAt: new Date(Date.now() + 120000) });
      if (!claim.affected) continue;
      try {
        await this.mail.send(email.recipient, email.subject, email.body, email.key);
        await this.emails.update(email.id, {
          status: 'sent', attempts: email.attempts + 1,
          ...(email.key.startsWith('password-reset:') ? { body: '' } : {}),
        });
      } catch (error) {
        const attempts = email.attempts + 1;
        await this.emails.update(email.id, {
          status: attempts >= 10 ? 'failed' : 'pending',
          attempts,
          // Un enlace de contraseña que ya no se enviará no debe quedar legible.
          ...(attempts >= 10 && email.key.startsWith('password-reset:') ? { body: '' } : {}),
          lastError: error instanceof Error ? error.message : 'Unknown email error',
          nextAttemptAt: new Date(Date.now() + Math.min(3600000, 30000 * 2 ** attempts)),
        });
      }
    }
    } finally {
      this.processing = false;
    }
  }
}
