// expo-server-sdk es ESM y Jest no lo transforma
jest.mock('expo-server-sdk', () => ({ __esModule: true, default: class {} }));

import { BadRequestException } from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { PaymentMethod } from './entities/payment.entity';

describe('PaymentsService test payments', () => {
  const originalEnv = process.env.NODE_ENV;
  const orders = { findOne: jest.fn() };
  const ordersService = { updatePaymentStatus: jest.fn() };
  const service = new PaymentsService(
    {} as never,
    orders as never,
    ordersService as never,
    { setContext: jest.fn() } as never,
    {} as never,
  );
  const pay = () =>
    service.create(
      { orderId: 'order' as never, method: PaymentMethod.TEST },
      'user' as never,
    );

  beforeEach(() => {
    jest.clearAllMocks();
    orders.findOne.mockResolvedValue(null);
  });
  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
  });

  it.each(['production', 'staging', undefined])(
    'rejects the test method when NODE_ENV is %s',
    async (env) => {
      if (env === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = env;

      await expect(pay()).rejects.toThrow(BadRequestException);
      expect(orders.findOne).not.toHaveBeenCalled();
      expect(ordersService.updatePaymentStatus).not.toHaveBeenCalled();
    },
  );

  it('still reaches the order lookup in development', async () => {
    process.env.NODE_ENV = 'development';
    await expect(pay()).rejects.toThrow('not found');
    expect(orders.findOne).toHaveBeenCalled();
  });
});
