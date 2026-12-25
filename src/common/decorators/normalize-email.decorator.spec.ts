import { ValidationPipe } from '@nestjs/common';
import { LoginDto } from '../../auth/dto/login.dto';
import { RegisterDto } from '../../auth/dto/register.dto';
import { RequestPasswordResetDto } from '../../auth/dto/request-password-reset.dto';
import { UpdateProfileDto } from '../../users/dto/update-profile.dto';
import { CreateUserDto } from '../../users/dto/create-user.dto';
import { UpdateUserDto } from '../../users/dto/update-user.dto';

// Same options as main.ts
const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  transformOptions: { enableImplicitConversion: true },
});
const password = 'Password123!';
const person = { name: 'Ana', lastName: 'Prueba' };
const roleId = '00000000-0000-4000-8000-000000000000';

describe('NormalizeEmail', () => {
  it.each([
    [LoginDto, { password }],
    [RegisterDto, { ...person, password }],
    [RequestPasswordResetDto, {}],
    [CreateUserDto, { ...person, password, roleId }],
    [UpdateUserDto, {}],
    [UpdateProfileDto, {}],
  ])('stores the account email in lowercase: %p', async (metatype, rest) => {
    const dto = (await pipe.transform(
      { ...rest, email: ' Ana.Perez@Gmail.COM ' },
      { type: 'body', metatype },
    )) as { email: string };
    expect(dto.email).toBe('ana.perez@gmail.com');
  });

  it('still rejects invalid emails and keeps it optional on updates', async () => {
    const send = (body: object, metatype: new () => object) =>
      pipe.transform(body, { type: 'body', metatype });
    await expect(
      send({ email: 'ANA' }, RequestPasswordResetDto),
    ).rejects.toThrow();
    await expect(send({ email: 5 }, RequestPasswordResetDto)).rejects.toThrow();
    await expect(send({ name: 'Ana' }, UpdateUserDto)).resolves.toEqual({
      name: 'Ana',
    });
  });
});
