// expo-server-sdk es ESM y Jest no lo transforma
jest.mock('expo-server-sdk', () => ({ __esModule: true, default: class {} }));

import { Order, OrderStatus, PaymentStatus } from './entities/order.entity';
import { OrdersService } from './orders.service';

const setup = (
  status = OrderStatus.PENDING,
  paymentStatus = PaymentStatus.PENDING,
) => {
  // Postgres devuelve los decimales como texto
  const order = {
    id: 'order',
    userId: 'user',
    status,
    paymentStatus,
    subtotal: '250.10',
    discountAmount: '20.00',
    taxAmount: '0.00',
    shippingCost: '10.00',
    total: '240.10',
  };
  const save = jest.fn();
  const query = {
    setLock: () => query,
    where: () => query,
    getOne: () => Promise.resolve({ status, paymentStatus }),
  };
  const manager = {
    getRepository: (entity: unknown) =>
      entity === Order ? { createQueryBuilder: () => query, save } : {},
  };
  const service = new OrdersService(
    {
      findOne: jest.fn().mockResolvedValue(order),
      manager: {
        transaction: (run: (value: unknown) => Promise<unknown>) =>
          run(manager),
      },
    } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    { setContext: jest.fn() } as never,
    {} as never,
  );
  const update = (shippingCost: number, isAdmin = true) =>
    service.update(
      'order' as never,
      { shippingCost },
      'user' as never,
      isAdmin,
    );
  return { update, save };
};

describe('OrdersService shipping cost', () => {
  it('updates the total', async () => {
    const { update, save } = setup();
    await update(15.2);
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ shippingCost: 15.2, total: 245.3 }),
    );
  });

  it('rejects customers', async () => {
    const { update, save } = setup();
    await expect(update(0, false)).rejects.toThrow('administrators');
    expect(save).not.toHaveBeenCalled();
  });

  it('rejects a change once the order is paid', async () => {
    const { update, save } = setup(OrderStatus.CONFIRMED, PaymentStatus.PAID);
    await expect(update(15)).rejects.toThrow('antes de confirmar el pago');
    expect(save).not.toHaveBeenCalled();
  });

  it('accepts the same cost on a paid order', async () => {
    const { update, save } = setup(OrderStatus.CONFIRMED, PaymentStatus.PAID);
    await update(10);
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ total: '240.10' }),
    );
  });
});
