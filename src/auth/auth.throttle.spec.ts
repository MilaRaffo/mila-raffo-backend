import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import type { App } from 'supertest/types';
import { getClientIp } from '../common/utils/client-ip';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PasswordResetService } from './password-reset.service';

describe('Auth rate limiting', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const response = { user: { role: { name: 'admin' } } };
    const moduleRef = await Test.createTestingModule({
      imports: [
        ThrottlerModule.forRoot({
          throttlers: [{ ttl: 60000, limit: 2 }],
          getTracker: getClientIp,
        }),
      ],
      controllers: [AuthController],
      providers: [
        {
          provide: AuthService,
          useValue: { login: () => response, register: () => response },
        },
        { provide: PasswordResetService, useValue: {} },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });
  afterEach(() => app.close());

  it.each(['login', 'admin/login', 'register'])(
    'limits %s per client IP',
    async (route) => {
      const post = (ip: string) =>
        request(app.getHttpServer())
          .post(`/auth/${route}`)
          .set('X-Real-IP', ip)
          .send({});

      expect((await post('1.1.1.1')).status).toBeLessThan(300);
      expect((await post('1.1.1.1')).status).toBeLessThan(300);
      expect((await post('1.1.1.1')).status).toBe(429);
      expect((await post('2.2.2.2')).status).toBeLessThan(300);
    },
  );
});
