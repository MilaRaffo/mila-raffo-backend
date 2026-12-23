// expo-server-sdk es ESM y Jest no lo transforma
jest.mock('expo-server-sdk', () => ({ __esModule: true, default: class {} }));

import { ValidationPipe } from '@nestjs/common';
import { CreateOrderDto } from './dto/create-order.dto';
import { OrdersService } from './orders.service';

const variantId = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const address = {
  firstName: 'Ana',
  lastName: 'Perez',
  streetAddress: 'Av. Larco 123',
  city: 'Lima',
  stateProvince: 'Miraflores',
  country: 'Perú',
};
const body = (overrides = {}, quantity: unknown = 1) => ({
  items: [{ variantId, quantity }],
  shippingAddress: { ...address, ...overrides },
  billingAddress: { ...address, ...overrides },
});

describe('CreateOrderDto', () => {
  // Misma configuración que main.ts
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: true },
  });
  const validate = (value: unknown) =>
    pipe.transform(value, {
      type: 'body',
      metatype: CreateOrderDto,
    }) as Promise<CreateOrderDto>;

  it.each([{}, { postalCode: '' }, { postalCode: '15074' }])(
    'accepts the postal code %j',
    async (overrides) => {
      await expect(validate(body(overrides))).resolves.toBeDefined();
    },
  );

  it.each([
    ['987 654 321', '987654321'],
    ['+51 987-654-321', '+51987654321'],
    ['', undefined],
  ])('normalizes the phone "%s"', async (phone, expected) => {
    const dto = await validate(body({ phone }));
    expect(dto.shippingAddress.phone).toBe(expected);
  });

  it('rejects invalid phones', async () => {
    await expect(validate(body({ phone: 'llámame' }))).rejects.toThrow();
  });

  it.each([1.5, 0, -1])('rejects quantity %s', async (quantity) => {
    await expect(validate(body({}, quantity))).rejects.toThrow();
  });
});

describe('OrdersService.create stock', () => {
  const setup = (stock: number) => {
    const transaction = jest.fn().mockRejectedValue(new Error('saved'));
    const orders = {
      create: jest.fn((value: unknown) => value),
      findOne: jest.fn().mockResolvedValue(null),
      manager: { transaction },
    };
    const variants = {
      find: jest.fn().mockResolvedValue([
        {
          id: variantId,
          stock,
          price: 100,
          sku: 'SKU',
          isAvailable: true,
          product: { name: 'Bolso', available: true },
        },
      ]),
    };
    const service = new OrdersService(
      orders as never,
      {} as never,
      variants as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { setContext: jest.fn() } as never,
      {} as never,
    );
    const create = (...quantities: number[]) =>
      service.create(
        {
          ...body(),
          items: quantities.map((quantity) => ({ variantId, quantity })),
        } as never,
        'user' as never,
      );
    return { create, transaction, orders };
  };

  it('rejects sold out variants', async () => {
    const { create, transaction } = setup(0);
    await expect(create(1)).rejects.toThrow('Bolso está agotado');
    expect(transaction).not.toHaveBeenCalled();
  });

  it('adds up repeated lines of the same variant', async () => {
    const { create, transaction } = setup(3);
    await expect(create(2, 2)).rejects.toThrow('Solo quedan 3 unidades');
    expect(transaction).not.toHaveBeenCalled();
  });

  it('saves when there is enough stock and no postal code', async () => {
    const { create, orders } = setup(3);
    await expect(create(3)).rejects.toThrow('saved');
    expect(orders.create).toHaveBeenCalledWith(
      expect.objectContaining({ shippingPostalCode: '', subtotal: 300 }),
    );
  });
});
