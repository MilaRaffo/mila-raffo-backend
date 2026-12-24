// expo-server-sdk es ESM y Jest no lo transforma
jest.mock('expo-server-sdk', () => ({ __esModule: true, default: class {} }));

import { OrderItem } from './entities/order-item.entity';
import { Order, OrderStatus, PaymentStatus } from './entities/order.entity';
import { OrdersService } from './orders.service';

const setup = (
  status: OrderStatus,
  paymentStatus: PaymentStatus,
  current = { status, paymentStatus },
) => {
  const order = { id: 'order', userId: 'user', status, paymentStatus };
  const update = jest.fn();
  const save = jest.fn();
  const increment = jest.fn();
  const query = {
    setLock: () => query,
    where: () => query,
    getOne: () => Promise.resolve(current),
  };
  const manager = {
    getRepository: (entity: unknown) => {
      if (entity === Order) {
        return { createQueryBuilder: () => query, update, save };
      }
      if (entity === OrderItem) {
        return {
          find: () => Promise.resolve([{ variantId: 'variant', quantity: 2 }]),
        };
      }
      return { increment };
    },
  };
  const orders = {
    findOne: jest.fn().mockResolvedValue(order),
    manager: {
      transaction: (run: (value: unknown) => Promise<unknown>) => run(manager),
    },
  };
  const service = new OrdersService(
    orders as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    { sendToUserIfOrdersEnabled: jest.fn() } as never,
    {} as never,
    { setContext: jest.fn() } as never,
    { enqueue: jest.fn() } as never,
  );
  jest.spyOn(service, 'findOne').mockResolvedValue({});
  return {
    cancelAsCustomer: () => service.cancel('order' as never, 'user' as never),
    setStatus: (next: OrderStatus) =>
      service.update('order' as never, { status: next }, undefined, true),
    update,
    save,
    increment,
  };
};

describe('OrdersService cancellations', () => {
  it('lets the customer cancel an unpaid order', async () => {
    const { cancelAsCustomer, update, increment } = setup(
      OrderStatus.PENDING,
      PaymentStatus.PENDING,
    );
    await cancelAsCustomer();
    expect(update).toHaveBeenCalledWith(
      { id: 'order' },
      { status: OrderStatus.CANCELLED },
    );
    expect(increment).not.toHaveBeenCalled();
  });

  it('does not let the customer cancel a paid order', async () => {
    const { cancelAsCustomer, update } = setup(
      OrderStatus.CONFIRMED,
      PaymentStatus.PAID,
    );
    await expect(cancelAsCustomer()).rejects.toThrow('Escríbenos');
    expect(update).not.toHaveBeenCalled();
  });

  it('fails when the payment arrives while cancelling', async () => {
    const { cancelAsCustomer, update } = setup(
      OrderStatus.PENDING,
      PaymentStatus.PENDING,
      { status: OrderStatus.CONFIRMED, paymentStatus: PaymentStatus.PAID },
    );
    await expect(cancelAsCustomer()).rejects.toThrow('cambió');
    expect(update).not.toHaveBeenCalled();
  });

  it.each([
    [OrderStatus.CONFIRMED, PaymentStatus.PAID],
    [OrderStatus.PROCESSING, PaymentStatus.PAID],
    [OrderStatus.CONFIRMED, PaymentStatus.REFUNDED],
  ])('returns the stock of a %s order (%s)', async (status, payment) => {
    const { setStatus, increment, save } = setup(status, payment);
    await setStatus(OrderStatus.CANCELLED);
    expect(increment).toHaveBeenCalledWith({ id: 'variant' }, 'stock', 2);
    expect(save).toHaveBeenCalled();
  });

  it.each([
    [OrderStatus.PENDING, PaymentStatus.PENDING],
    [OrderStatus.SHIPPED, PaymentStatus.PAID],
    [OrderStatus.CANCELLED, PaymentStatus.PAID],
  ])('keeps the stock of a %s order (%s)', async (status, payment) => {
    const { setStatus, increment } = setup(status, payment);
    await setStatus(OrderStatus.CANCELLED);
    expect(increment).not.toHaveBeenCalled();
  });

  it('does not reopen a cancelled order', async () => {
    const { setStatus, save } = setup(
      OrderStatus.CANCELLED,
      PaymentStatus.PAID,
    );
    await expect(setStatus(OrderStatus.CONFIRMED)).rejects.toThrow('reopened');
    expect(save).not.toHaveBeenCalled();
  });
});
