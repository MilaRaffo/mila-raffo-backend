import {
  ExecutionContext,
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import type { App } from 'supertest/types';
import { IsNull } from 'typeorm';
import { LoggerService } from '../common/services/logger.service';
import { MailQueueService } from '../mail/mail-queue.service';
import { RoleName } from '../roles/entities/role.entity';
import { User } from '../users/entities/user.entity';
import { PasswordReset } from './entities/password-reset.entity';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { PasswordResetService } from './password-reset.service';
import { UserPasswordController } from './user-password.controller';

const SUPERADMIN_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const NEW_PASSWORD = 'NuevaClave2027';

interface RequestWithUser {
  headers: Record<string, string | undefined>;
  user?: unknown;
}

describe('UserPasswordController', () => {
  let app: INestApplication<App>;
  let target: Partial<User> | null;
  let transactional: unknown;
  let userUpdate: { password?: string; tokenVersion?: () => string };
  const enqueue = jest.fn();
  const security = jest.fn();
  const saveReset = jest.fn();
  const resetUpdate = jest.fn();

  beforeEach(async () => {
    jest.clearAllMocks();
    saveReset.mockResolvedValue({ id: 'reset-id' });
    userUpdate = {};
    target = {
      id: USER_ID,
      name: 'Ana',
      email: 'ana@example.com',
      isActive: true,
    };

    const users = {
      findOne: () => Promise.resolve(target),
      update: (_: unknown, values: typeof userUpdate) => {
        userUpdate = values;
        return Promise.resolve({ affected: 1 });
      },
    };
    const resets = { save: saveReset, update: resetUpdate };
    // Solo la transacción puede escribir: los repositorios inyectados no tienen esos métodos.
    transactional = {
      getRepository: (entity: unknown) => (entity === User ? users : resets),
    };
    const manager = {
      transaction: (run: (m: unknown) => Promise<unknown>) =>
        run(transactional),
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [UserPasswordController],
      providers: [
        PasswordResetService,
        {
          provide: getRepositoryToken(PasswordReset),
          useValue: { manager },
        },
        {
          provide: getRepositoryToken(User),
          useValue: { findOne: users.findOne },
        },
        { provide: MailQueueService, useValue: { enqueue } },
        { provide: LoggerService, useValue: { security } },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          const req = context.switchToHttp().getRequest<RequestWithUser>();
          const role = req.headers['x-role'];
          if (!role) throw new UnauthorizedException();
          req.user = { id: SUPERADMIN_ID, role: { name: role } };
          return true;
        },
      })
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });
  afterEach(() => app.close());

  const setPassword = (
    role: string,
    newPassword = NEW_PASSWORD,
    id = USER_ID,
  ) =>
    request(app.getHttpServer())
      .patch(`/users/${id}/password`)
      .set('x-role', role)
      .send({ newPassword });
  const sendEmail = (role: string) =>
    request(app.getHttpServer())
      .post(`/users/${USER_ID}/password-reset-email`)
      .set('x-role', role);

  it('sets a hashed password, closes sessions and voids pending links', async () => {
    const response = await setPassword(RoleName.SUPERADMIN);

    expect(response.status).toBe(200);
    expect(await bcrypt.compare(NEW_PASSWORD, userUpdate.password!)).toBe(true);
    expect(userUpdate.tokenVersion?.()).toBe('token_version + 1');
    expect(resetUpdate).toHaveBeenCalledWith(
      { userId: USER_ID, usedAt: IsNull() },
      { usedAt: expect.any(Date) as Date },
    );
  });

  it('records who did it without exposing the password', async () => {
    const response = await setPassword(RoleName.SUPERADMIN);

    expect(security).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ userId: SUPERADMIN_ID, resourceId: USER_ID }),
    );
    const visible =
      JSON.stringify(response.body) + JSON.stringify(security.mock.calls);
    expect(visible).not.toContain(NEW_PASSWORD);
    expect(visible).not.toContain(userUpdate.password);
  });

  it.each([RoleName.ADMIN, RoleName.CLIENT])('forbids %s', async (role) => {
    expect((await setPassword(role)).status).toBe(403);
    expect((await sendEmail(role)).status).toBe(403);
    expect(userUpdate).toEqual({});
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('requires a session', async () => {
    const response = await request(app.getHttpServer())
      .patch(`/users/${USER_ID}/password`)
      .send({ newPassword: NEW_PASSWORD });
    expect(response.status).toBe(401);
  });

  it.each(['corta', 'x'.repeat(51)])(
    'rejects the invalid length of %s',
    async (password) => {
      expect((await setPassword(RoleName.SUPERADMIN, password)).status).toBe(
        400,
      );
      expect(userUpdate).toEqual({});
    },
  );

  // Postgres compara los UUID sin distinguir mayúsculas.
  it.each([SUPERADMIN_ID, SUPERADMIN_ID.toUpperCase()])(
    'does not change your own password without the current one (%s)',
    async (id) => {
      const response = await setPassword(RoleName.SUPERADMIN, NEW_PASSWORD, id);
      expect(response.status).toBe(400);
      expect(userUpdate).toEqual({});
    },
  );

  it('emails a 24 hour link to the password page', async () => {
    const before = Date.now();
    const response = await sendEmail(RoleName.SUPERADMIN);

    expect(response.status).toBe(202);
    // El enlace nuevo reemplaza a los anteriores.
    expect(resetUpdate).toHaveBeenCalledWith(
      { userId: USER_ID, usedAt: IsNull() },
      { usedAt: expect.any(Date) as Date },
    );
    const [saved] = saveReset.mock.calls[0] as [PasswordReset];
    const hours = (saved.expiresAt.getTime() - before) / 3_600_000;
    expect(hours).toBeCloseTo(24, 1);
    const [key, recipient, , content] = enqueue.mock.calls[0] as unknown[];
    // La cola borra el cuerpo enviado según este prefijo.
    expect(key).toBe('password-reset:reset-id');
    expect(recipient).toBe('ana@example.com');
    expect(JSON.stringify(content)).toMatch(
      /\/restablecer-contrasena\?token=[0-9a-f]{64}/,
    );
    expect((enqueue.mock.calls[0] as unknown[])[4]).toBe(transactional);
    expect(JSON.stringify(response.body)).not.toContain('token');
  });

  it('does not email an inactive account', async () => {
    target!.isActive = false;
    expect((await sendEmail(RoleName.SUPERADMIN)).status).toBe(400);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown user', async () => {
    target = null;
    expect((await setPassword(RoleName.SUPERADMIN)).status).toBe(404);
    expect((await sendEmail(RoleName.SUPERADMIN)).status).toBe(404);
  });
});
