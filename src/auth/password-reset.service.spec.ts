import { BadRequestException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { MailQueueService } from '../mail/mail-queue.service';
import { User } from '../users/entities/user.entity';
import { PasswordReset } from './entities/password-reset.entity';
import { PasswordResetService } from './password-reset.service';

describe('PasswordResetService public flow', () => {
  const setup = (
    user: Partial<User> | null,
    reset?: Partial<PasswordReset>,
  ) => {
    const save = jest.fn().mockResolvedValue({ id: 'reset-id' });
    const execute = jest.fn().mockResolvedValue({});
    const enqueue = jest.fn();
    const builder = {
      setLock: () => builder,
      where: () => builder,
      update: () => builder,
      set: () => builder,
      getOne: () => Promise.resolve(reset ?? null),
      execute,
    };
    const repository = {
      save,
      findOne: () => Promise.resolve(reset ?? null),
      createQueryBuilder: () => builder,
    };
    const manager = {
      transaction: (run: (m: unknown) => Promise<unknown>) =>
        run({ getRepository: () => repository }),
    };
    const service = new PasswordResetService(
      { manager } as unknown as Repository<PasswordReset>,
      {
        findOne: () => Promise.resolve(user),
      } as unknown as Repository<User>,
      { enqueue } as unknown as MailQueueService,
    );
    return { service, save, execute, enqueue };
  };
  const ana = { id: 'user-id', name: 'Ana', email: 'ana@example.com' };

  it('emails a 30 minute link', async () => {
    const { service, save, enqueue } = setup({ ...ana, isActive: true });
    const before = Date.now();
    await service.request(ana.email);

    const [saved] = save.mock.calls[0] as [PasswordReset];
    const minutes = (saved.expiresAt.getTime() - before) / 60_000;
    expect(minutes).toBeCloseTo(30, 0);
    const [, recipient, , content] = enqueue.mock.calls[0] as unknown[];
    const body = JSON.stringify(content);
    expect(recipient).toBe(ana.email);
    expect(body).toContain('30 minutos');
    expect(body).toMatch(/\/restablecer-contrasena\?token=[0-9a-f]{64}/);
  });

  it('does not reveal whether the account exists or is inactive', async () => {
    const active = setup({ ...ana, isActive: true });
    const message = await active.service.request(ana.email);
    for (const user of [null, { ...ana, isActive: false }]) {
      const { service, enqueue } = setup(user);
      expect(await service.request(ana.email)).toEqual(message);
      expect(enqueue).not.toHaveBeenCalled();
    }
  });

  it.each([
    ['unknown', undefined],
    ['used', { usedAt: new Date(), expiresAt: new Date(Date.now() + 60_000) }],
    ['expired', { expiresAt: new Date(Date.now() - 1) }],
  ])('rejects a link that is %s', async (_, reset) => {
    const { service, execute } = setup(null, reset);
    await expect(service.complete('token', 'NuevaClave')).rejects.toThrow(
      BadRequestException,
    );
    expect(execute).not.toHaveBeenCalled();
  });

  it('accepts a valid link and marks it as used', async () => {
    const reset: Partial<PasswordReset> = {
      userId: ana.id,
      expiresAt: new Date(Date.now() + 60_000),
    };
    const { service, save } = setup(null, reset);
    await service.complete('token', 'NuevaClave');
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ usedAt: expect.any(Date) as Date }),
    );
  });
});
