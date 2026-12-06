import { MailQueueService } from './mail-queue.service';
import { MailService } from './mail.service';
import { OutboundEmail } from './entities/outbound-email.entity';
import { Repository } from 'typeorm';

describe('MailQueueService', () => {
  it('retries a failed delivery without marking it sent', async () => {
    const email = {
      id: '641bb58b-fd0a-4bc6-8045-537439f25094',
      key: 'order:test:requested', recipient: 'customer@example.com',
      subject: 'Solicitud', body: 'Recibida', attempts: 0,
    } as OutboundEmail;
    const repository = {
      find: jest.fn().mockResolvedValue([email]),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    } as unknown as Repository<OutboundEmail>;
    const mail = { send: jest.fn().mockRejectedValue(new Error('Resend unavailable')) } as unknown as MailService;
    const queue = new MailQueueService(repository, mail);

    await queue.processPending();

    expect(mail.send).toHaveBeenCalledWith(email.recipient, email.subject, email.body, email.key);
    expect(repository.update).toHaveBeenCalledWith(email.id, expect.objectContaining({
      status: 'pending', attempts: 1, lastError: 'Resend unavailable',
    }));
  });
});
