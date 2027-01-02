import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { BRAND, parseEmail, renderHtml, renderText } from './email-content';

@Injectable()
export class MailService {
  async send(to: string, subject: string, body: string, idempotencyKey?: string): Promise<void> {
    const key = process.env.RESEND_API_KEY;
    const from = process.env.RESEND_FROM_EMAIL;
    if (!key || !from) {
      throw new ServiceUnavailableException('Email delivery is not configured');
    }
    const address = /<([^>]+)>/.exec(from)?.[1] ?? from;
    const content = parseEmail(body);

    let response: Response;
    try {
      response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
          ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
        },
        body: JSON.stringify({
          from: `${BRAND} <${address}>`,
          to: [to],
          subject,
          ...(content
            ? { text: renderText(content), html: renderHtml(content) }
            : { text: body }),
        }),
        signal: AbortSignal.timeout(10000),
      });
    } catch {
      throw new ServiceUnavailableException('Email delivery is unavailable');
    }

    if (!response.ok) {
      throw new ServiceUnavailableException('Email delivery failed');
    }
  }
}
