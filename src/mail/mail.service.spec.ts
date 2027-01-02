import { ServiceUnavailableException } from '@nestjs/common';
import { serializeEmail } from './email-content';
import { MailService } from './mail.service';

describe('MailService', () => {
  const service = new MailService();
  const originalKey = process.env.RESEND_API_KEY;
  const originalFrom = process.env.RESEND_FROM_EMAIL;

  afterEach(() => {
    if (originalKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = originalKey;
    if (originalFrom === undefined) delete process.env.RESEND_FROM_EMAIL;
    else process.env.RESEND_FROM_EMAIL = originalFrom;
    jest.restoreAllMocks();
  });

  it('does not claim success without configuration', async () => {
    delete process.env.RESEND_API_KEY;
    delete process.env.RESEND_FROM_EMAIL;
    await expect(service.send('a@example.com', 'Subject', 'Body')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('sends from the configured domain through Resend', async () => {
    process.env.RESEND_API_KEY = 'test-key';
    process.env.RESEND_FROM_EMAIL = 'Mila Raffo <hello@milaraffo.com>';
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true } as Response);

    await service.send('client@example.com', 'Subject', 'Body');

    expect(fetchMock).toHaveBeenCalledWith('https://api.resend.com/emails', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({
        from: 'MilaRaffo <hello@milaraffo.com>',
        to: ['client@example.com'],
        subject: 'Subject',
        text: 'Body',
      }),
    }));
  });

  it.each(['hello@milaraffo.com', 'Otro <hello@milaraffo.com>'])(
    'sends designed emails as text and HTML under the brand name (%s)',
    async (from) => {
      process.env.RESEND_API_KEY = 'test-key';
      process.env.RESEND_FROM_EMAIL = from;
      const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true } as Response);

      await service.send('ana@example.com', 'Subject', serializeEmail({
        title: 'Hola', blocks: [{ type: 'button', label: 'Abrir', url: 'https://milaraffo.com/x' }],
      }));

      const sent = JSON.parse(fetchMock.mock.calls[0][1]!.body as string) as Record<string, string>;
      expect(sent.from).toBe('MilaRaffo <hello@milaraffo.com>');
      expect(sent.text).toContain('Abrir: https://milaraffo.com/x');
      expect(sent.html).toContain('href="https://milaraffo.com/x"');
    },
  );
});
