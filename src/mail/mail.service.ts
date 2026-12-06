import { Injectable, ServiceUnavailableException } from '@nestjs/common';

@Injectable()
export class MailService {
  async send(to: string, subject: string, text: string, idempotencyKey?: string): Promise<void> {
    const key = process.env.RESEND_API_KEY;
    const from = process.env.RESEND_FROM_EMAIL;
    if (!key || !from) {
      throw new ServiceUnavailableException('Email delivery is not configured');
    }

    let response: Response;
    try {
      response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
          ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
        },
        body: JSON.stringify({ from, to: [to], subject, text }),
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
