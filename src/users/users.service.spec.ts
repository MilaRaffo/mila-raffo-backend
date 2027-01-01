import * as bcrypt from 'bcrypt';
import { type UUID } from 'crypto';
import { IsNull, Repository } from 'typeorm';
import { PasswordResetService } from '../auth/password-reset.service';
import { User } from './entities/user.entity';
import { UsersService } from './users.service';

const ID = '22222222-2222-4222-8222-222222222222' as UUID;

describe('UsersService edits', () => {
  const setup = () => {
    const user = {
      id: ID,
      name: 'Ana',
      email: 'ana@example.com',
      role: { id: 'role', name: 'client' },
      tokenVersion: 1,
    };
    const userUpdate = jest.fn();
    const resetUpdate = jest.fn();
    const repository = {
      findOne: ({ where }: { where: { id?: string } }) =>
        Promise.resolve(where.id ? user : null),
      manager: {
        transaction: (run: (m: unknown) => Promise<unknown>) =>
          run({
            getRepository: (entity: unknown) => ({
              update: entity === User ? userUpdate : resetUpdate,
            }),
          }),
      },
    } as unknown as Repository<User>;
    const service = new UsersService(repository, {} as PasswordResetService);
    return { service, userUpdate, resetUpdate };
  };

  it.each(['update', 'updateProfile'] as const)(
    '%s voids links sent to the previous address',
    async (method) => {
      const { service, userUpdate, resetUpdate } = setup();
      await service[method](ID, { email: 'nuevo@example.com' });
      expect(userUpdate).toHaveBeenCalledWith(
        { id: ID },
        { email: 'nuevo@example.com' },
      );
      expect(resetUpdate).toHaveBeenCalledWith(
        { userId: ID, usedAt: IsNull() },
        { usedAt: expect.any(Date) as Date },
      );
    },
  );

  it.each(['update', 'updateProfile'] as const)(
    '%s writes only the received fields and keeps links',
    async (method) => {
      const { service, userUpdate, resetUpdate } = setup();
      await service[method](ID, { phone: '999', email: 'ana@example.com' });
      expect(userUpdate).toHaveBeenCalledWith(
        { id: ID },
        { phone: '999', email: 'ana@example.com' },
      );
      expect(resetUpdate).not.toHaveBeenCalled();
    },
  );

  it('changes the role without writing the loaded relation back', async () => {
    const { service, userUpdate } = setup();
    await service.update(ID, { roleId: 'new-role' });
    expect(userUpdate).toHaveBeenCalledWith({ id: ID }, { roleId: 'new-role' });
  });

  it('accepts an empty edit', async () => {
    const { service, userUpdate } = setup();
    await service.update(ID, {});
    expect(userUpdate).not.toHaveBeenCalled();
  });
});

describe('UsersService creation', () => {
  const dto = { name: 'Ana', lastName: 'Ruiz', email: 'ana@example.com' };

  const setup = () => {
    let saved: Partial<User> | undefined;
    const create = jest.fn((values: Partial<User>) => values);
    const users = {
      create,
      save: (user: Partial<User>) => {
        saved = { ...user, id: ID };
        return Promise.resolve(saved);
      },
      findOne: ({ where }: { where: { id?: string } }) =>
        Promise.resolve(where.id ? saved : null),
    };
    const manager = { getRepository: () => users };
    const transaction = jest.fn((run: (m: unknown) => Promise<unknown>) =>
      run(manager),
    );
    const sendWelcomeEmail = jest.fn();
    const service = new UsersService(
      { ...users, manager: { transaction } } as unknown as Repository<User>,
      { sendWelcomeEmail } as unknown as PasswordResetService,
    );
    const storedHash = () => create.mock.calls[0][0].password as string;
    return { service, manager, transaction, sendWelcomeEmail, storedHash };
  };

  it('emails the new user in the same transaction', async () => {
    const { service, manager, sendWelcomeEmail, storedHash } = setup();
    await service.createAndNotify({ ...dto, password: 'ClaveInicial1' });
    expect(sendWelcomeEmail).toHaveBeenCalledTimes(1);
    expect(sendWelcomeEmail).toHaveBeenCalledWith(
      expect.objectContaining({ id: ID, email: dto.email }),
      manager,
    );
    expect(await bcrypt.compare('ClaveInicial1', storedHash())).toBe(true);
  });

  it.each([undefined, null])(
    'sets an unguessable password when it receives %s',
    async (password) => {
      const { service, storedHash } = setup();
      await service.createAndNotify({ ...dto, password } as typeof dto);
      expect(storedHash()).toMatch(/^\$2b\$10\$/);
      for (const guess of ['', 'undefined', 'null']) {
        expect(await bcrypt.compare(guess, storedHash())).toBe(false);
      }
    },
  );

  it('fails the creation when the email cannot be queued', async () => {
    const { service, sendWelcomeEmail } = setup();
    sendWelcomeEmail.mockRejectedValue(new Error('queue down'));
    await expect(service.createAndNotify(dto)).rejects.toThrow('queue down');
  });

  it('does not email people who register themselves', async () => {
    const { service, sendWelcomeEmail } = setup();
    await service.create({ ...dto, password: 'ClaveInicial1' });
    expect(sendWelcomeEmail).not.toHaveBeenCalled();
  });
});
