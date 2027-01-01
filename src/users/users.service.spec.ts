import { type UUID } from 'crypto';
import { IsNull, Repository } from 'typeorm';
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
    return { service: new UsersService(repository), userUpdate, resetUpdate };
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
