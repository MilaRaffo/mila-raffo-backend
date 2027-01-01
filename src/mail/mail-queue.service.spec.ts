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

  it.each([
    [8, { status: 'pending' }],
    [9, { status: 'failed', body: '' }],
  ])('clears a password link only when it gives up (attempt %i)', async (attempts, expected) => {
    const email = {
      id: '641bb58b-fd0a-4bc6-8045-537439f25094', key: 'password-reset:test', recipient: 'ana@example.com',
      subject: 'Contraseña', body: 'https://example.com/?token=secreto', attempts,
    } as unknown as OutboundEmail;
    const update = jest.fn().mockResolvedValue({ affected: 1 });
    const repository = { find: jest.fn().mockResolvedValue([email]), update } as unknown as Repository<OutboundEmail>;
    const mail = { send: jest.fn().mockRejectedValue(new Error('down')) } as unknown as MailService;

    await new MailQueueService(repository, mail).processPending();

    const [, values] = update.mock.calls.at(-1) as [string, Record<string, unknown>];
    expect(values).toMatchObject(expected);
    expect('body' in values).toBe('body' in expected);
  });
});
