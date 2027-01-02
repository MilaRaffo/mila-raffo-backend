import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository, In, Like, MoreThanOrEqual } from 'typeorm';
import { CreateOrderDto } from './dto/create-order.dto';
import { UpdateOrderDto } from './dto/update-order.dto';
import { Order, OrderStatus, PaymentStatus } from './entities/order.entity';
import { OrderItem } from './entities/order-item.entity';
import { Variant } from '../variants/entities/variant.entity';
import { Product } from '../products/entities/product.entity';
import { CouponsService } from '../coupons/coupons.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ShipmentsService } from '../shipments/shipments.service';
import { LoggerService } from '../common/services/logger.service';
import {
  contactNote,
  type EmailBlock,
  ordersButton,
  soles,
} from '../mail/email-content';
import { MailQueueService } from '../mail/mail-queue.service';
import { PaginationDto } from '../common/dto/pagination.dto';
import { type UUID } from 'crypto';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';

@Injectable()
export class OrdersService {
  constructor(
    @InjectRepository(Order)
    private readonly orderRepository: Repository<Order>,
    @InjectRepository(OrderItem)
    private readonly orderItemRepository: Repository<OrderItem>,
    @InjectRepository(Variant)
    private readonly variantRepository: Repository<Variant>,
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    private readonly couponsService: CouponsService,
    private readonly notificationsService: NotificationsService,
    private readonly shipmentsService: ShipmentsService,
    private readonly logger: LoggerService,
    private readonly mail: MailQueueService,
  ) {
    this.logger.setContext('OrdersService');
  }

  async create(
    createOrderDto: CreateOrderDto,
    userId: UUID,
  ): Promise<Record<string, unknown>> {
    const { items, shippingAddress, billingAddress, couponCode, notes } =
      createOrderDto;

    // Validar que hay items
    if (!items || items.length === 0) {
      throw new BadRequestException('Order must contain at least one item');
    }

    // Obtener variantes con productos
    const variantIds = [...new Set(items.map((item) => item.variantId))];
    const variants = await this.variantRepository.find({
      where: { id: In(variantIds) },
      relations: ['product'],
    });

    if (variants.length !== variantIds.length) {
      throw new NotFoundException('One or more variants not found');
    }

    // Verificar disponibilidad
    for (const variant of variants) {
      if (!variant.isAvailable || !variant.product.available) {
        throw new BadRequestException(
          `${variant.product.name} no está disponible`,
        );
      }

      // Una misma variante puede venir en varias líneas. El stock se reserva
      // al confirmar el pago; aquí solo se evita aceptar pedidos imposibles.
      const requested = items
        .filter((item) => item.variantId === variant.id)
        .reduce((sum, item) => sum + item.quantity, 0);
      if (requested > variant.stock) {
        throw new BadRequestException(
          variant.stock > 0
            ? `Solo quedan ${variant.stock} unidades de ${variant.product.name}`
            : `${variant.product.name} está agotado`,
        );
      }
    }

    // Calcular subtotal
    let subtotal = 0;
    const orderItems: Partial<OrderItem>[] = [];

    for (const item of items) {
      const variant = variants.find((v) => v.id === item.variantId);
      if (!variant) continue;

      const itemSubtotal = variant.price * item.quantity;
      subtotal += itemSubtotal;

      orderItems.push({
        variantId: variant.id,
        productName: variant.product.name,
        sku: variant.sku,
        quantity: item.quantity,
        unitPrice: variant.price,
        subtotal: itemSubtotal,
        discount: 0,
        total: itemSubtotal,
      });
    }

    // Aplicar cupón si existe
    let discountAmount = 0;
    let couponId: UUID | undefined;
    let validCouponCode: string | undefined;

    if (couponCode) {
      const validation = await this.couponsService.validateCoupon(
        couponCode,
        userId,
        subtotal,
      );

      const validatedCouponId = validation.coupon?.id;

      if (
        validation.valid &&
        validation.discount &&
        typeof validatedCouponId === 'string'
      ) {
        discountAmount = validation.discount;
        couponId = validatedCouponId as UUID;
        validCouponCode = couponCode.toUpperCase();
      }
    }

    // Los precios publicados ya son finales. El envío y el pago se coordinan
    // por WhatsApp/Yape/Plin/transferencia en el flujo asistido inicial.
    const shippingCost = 0;
    const taxAmount = 0;
    const total = subtotal - discountAmount;

    // Generar número de orden único
    const orderNumber = await this.generateOrderNumber();

    // Crear orden
    const order = this.orderRepository.create({
      orderNumber,
      userId,
      status: OrderStatus.PENDING,
      paymentStatus: PaymentStatus.PENDING,
      subtotal,
      discountAmount,
      shippingCost,
      taxAmount,
      total,
      couponId,
      couponCode: validCouponCode,
      shippingFirstName: shippingAddress.firstName,
      shippingLastName: shippingAddress.lastName,
      shippingStreetAddress: shippingAddress.streetAddress,
      shippingApartment: shippingAddress.apartment,
      shippingCity: shippingAddress.city,
      shippingStateProvince: shippingAddress.stateProvince,
      shippingPostalCode: shippingAddress.postalCode ?? '',
      shippingCountry: shippingAddress.country,
      shippingPhone: shippingAddress.phone,
      billingFirstName: billingAddress.firstName,
      billingLastName: billingAddress.lastName,
      billingStreetAddress: billingAddress.streetAddress,
      billingApartment: billingAddress.apartment,
      billingCity: billingAddress.city,
      billingStateProvince: billingAddress.stateProvince,
      billingPostalCode: billingAddress.postalCode ?? '',
      billingCountry: billingAddress.country,
      billingPhone: billingAddress.phone,
      notes,
    });

    const savedOrder = await this.orderRepository.manager.transaction(async (manager) => {
      const saved = await manager.getRepository(Order).save(order);
      await manager.getRepository(OrderItem).save(orderItems.map((item) =>
        manager.getRepository(OrderItem).create({ ...item, orderId: saved.id }),
      ));
      const customer = await manager.getRepository(Order).findOne({ where: { id: saved.id }, relations: ['user'] });
      if (customer?.user?.email) {
        await this.mail.enqueue(
          `order:${saved.id}:requested`, customer.user.email,
          `Recibimos tu solicitud ${orderNumber}`,
          {
            title: 'Recibimos tu solicitud',
            preview: 'Te escribiremos por WhatsApp para coordinar.',
            blocks: [
              { type: 'text', text: `Gracias, ${customer.user.name}. Te escribiremos por WhatsApp para coordinar la disponibilidad, el envío y el pago.` },
              { type: 'text', strong: 'Tu pedido aún no está confirmado.', text: 'Te avisaremos por correo cuando confirmemos el pago.' },
              { type: 'divider' },
              { type: 'text', strong: `Solicitud ${orderNumber}`, text: '' },
              this.orderRows(saved, orderItems),
              ordersButton(),
            ],
          },
          manager,
        );
      }
      await this.notifyBusiness(manager, saved, orderItems, customer?.user?.email);
      return saved;
    });

    // Registrar uso de cupón si se aplicó
    if (couponId && discountAmount > 0 && validCouponCode) {
      await this.couponsService.recordUsage(
        couponId,
        userId,
        savedOrder.id,
        discountAmount,
      );
      this.logger.couponUsed(validCouponCode, userId, discountAmount);
    }

    // Log de creación de orden
    this.logger.orderCreated(savedOrder.id, userId, total);
    this.logger.log(`Order created successfully`, {
      orderId: savedOrder.id,
      orderNumber,
      userId,
      itemCount: items.length,
      total,
      hasCoupon: !!couponId,
    });

    return this.findOne(savedOrder.id, userId);
  }

  async findAll(
    paginationDto: PaginationDto,
    userId?: UUID,
    isAdmin = false,
  ): Promise<PaginatedResult<Record<string, unknown>>> {
    const { limit = 10, offset = 0 } = paginationDto;

    const queryBuilder = this.orderRepository
      .createQueryBuilder('order')
      .leftJoinAndSelect('order.items', 'items')
      .leftJoinAndSelect('order.user', 'user')
      .leftJoinAndSelect('order.shipment', 'shipment')
      .skip(offset)
      .take(limit)
      .orderBy('order.createdAt', 'DESC');

    // Si no es admin, filtrar por usuario
    if (!isAdmin && userId) {
      queryBuilder.where('order.userId = :userId', { userId });
    }

    const [data, total] = await queryBuilder.getManyAndCount();

    return {
      data: data.map((order) => this.mapOrder(order)),
      pagination: {
        total,
        limit,
        offset,
      },
    };
  }

  async findOne(
    id: UUID,
    userId?: UUID,
    isAdmin = false,
  ): Promise<Record<string, unknown>> {
    const order = await this.findOneEntity(id, userId, isAdmin);
    return this.mapOrder(order);
  }

  private async findOneEntity(
    id: UUID,
    userId?: UUID,
    isAdmin = false,
  ): Promise<Order> {
    const order = await this.orderRepository.findOne({
      where: { id },
      relations: ['items', 'items.variant', 'user', 'shipment'],
    });

    if (!order) {
      throw new NotFoundException(`Order with ID ${id} not found`);
    }

    // Verificar permisos
    if (!isAdmin && userId && order.userId !== userId) {
      throw new ForbiddenException('You do not have access to this order');
    }

    return order;
  }

  async findByOrderNumber(
    orderNumber: string,
    userId?: UUID,
    isAdmin = false,
  ): Promise<Record<string, unknown>> {
    const order = await this.orderRepository.findOne({
      where: { orderNumber },
      relations: ['items', 'items.variant', 'user', 'shipment'],
    });

    if (!order) {
      throw new NotFoundException(`Order with number ${orderNumber} not found`);
    }

    // Verificar permisos
    if (!isAdmin && userId && order.userId !== userId) {
      throw new ForbiddenException('You do not have access to this order');
    }

    return this.mapOrder(order);
  }

  async update(
    id: UUID,
    updateOrderDto: UpdateOrderDto,
    userId?: UUID,
    isAdmin = false,
  ): Promise<Record<string, unknown>> {
    const order = await this.findOneEntity(id, userId, isAdmin);

    // Solo admin puede actualizar status y tracking
    if (
      !isAdmin &&
      (updateOrderDto.status ||
        updateOrderDto.trackingNumber ||
        updateOrderDto.shippingCost != null)
    ) {
      throw new ForbiddenException(
        'Only administrators can update order status and tracking',
      );
    }

    if (
      order.status === OrderStatus.CANCELLED &&
      updateOrderDto.status &&
      updateOrderDto.status !== OrderStatus.CANCELLED
    ) {
      throw new BadRequestException('Cancelled orders cannot be reopened');
    }

    if (
      updateOrderDto.status &&
      [OrderStatus.CONFIRMED, OrderStatus.PROCESSING, OrderStatus.SHIPPED, OrderStatus.DELIVERED].includes(updateOrderDto.status) &&
      order.paymentStatus !== PaymentStatus.PAID
    ) {
      throw new BadRequestException('Confirm the payment before advancing this order');
    }

    // Actualizar timestamps según estado
    if (updateOrderDto.status === OrderStatus.SHIPPED && !order.shippedAt) {
      order.shippedAt = new Date();
    }
    if (updateOrderDto.status === OrderStatus.DELIVERED && !order.deliveredAt) {
      order.deliveredAt = new Date();
    }

    const { shippingCost, ...changes } = updateOrderDto;
    if (shippingCost != null && shippingCost !== Number(order.shippingCost)) {
      if (
        order.status !== OrderStatus.PENDING ||
        [PaymentStatus.PAID, PaymentStatus.REFUNDED].includes(
          order.paymentStatus,
        )
      ) {
        throw new BadRequestException(
          'El costo de envío solo se puede cambiar antes de confirmar el pago',
        );
      }
      order.shippingCost = shippingCost;
      order.total = Number(
        (
          Number(order.subtotal) -
          Number(order.discountAmount) +
          Number(order.taxAmount) +
          shippingCost
        ).toFixed(2),
      );
    }

    const prevStatus = order.status;
    const prevPaymentStatus = order.paymentStatus;
    Object.assign(order, changes);
    await this.orderRepository.manager.transaction(async (manager) => {
      await this.lockUnchanged(manager, id, prevStatus, prevPaymentStatus);
      if (
        updateOrderDto.status === OrderStatus.CANCELLED &&
        [OrderStatus.CONFIRMED, OrderStatus.PROCESSING].includes(prevStatus) &&
        [PaymentStatus.PAID, PaymentStatus.REFUNDED].includes(prevPaymentStatus)
      ) {
        await this.returnStock(manager, id);
      }
      await manager.getRepository(Order).save(order);
      if (updateOrderDto.status === OrderStatus.SHIPPED && prevStatus !== OrderStatus.SHIPPED && order.user?.email) {
        await this.mail.enqueue(
          `order:${order.id}:shipped`, order.user.email,
          `Tu pedido ${order.orderNumber} va en camino`,
          {
            title: 'Tu pedido va en camino',
            preview: order.trackingNumber ? `Número de seguimiento: ${order.trackingNumber}` : 'Ya lo enviamos.',
            blocks: [
              { type: 'text', text: `Hola, ${order.user.name}. Ya enviamos tu pedido ${order.orderNumber}.` },
              ...(order.trackingNumber
                ? [{ type: 'highlight' as const, label: 'Número de seguimiento', value: order.trackingNumber }]
                : []),
              ordersButton(),
              contactNote('¿Alguna duda con tu entrega? Escríbenos a'),
            ],
          },
          manager,
        );
      }
    });

    const notifiableStatuses: OrderStatus[] = [
      OrderStatus.CONFIRMED,
      OrderStatus.PROCESSING,
      OrderStatus.SHIPPED,
      OrderStatus.DELIVERED,
      OrderStatus.CANCELLED,
    ];
    if (
      updateOrderDto.status &&
      updateOrderDto.status !== prevStatus &&
      notifiableStatuses.includes(updateOrderDto.status)
    ) {
      const statusLabel: Record<string, string> = {
        [OrderStatus.CONFIRMED]: 'confirmado',
        [OrderStatus.PROCESSING]: 'en preparación',
        [OrderStatus.SHIPPED]: 'enviado',
        [OrderStatus.DELIVERED]: 'entregado',
        [OrderStatus.CANCELLED]: 'cancelado',
      };
      void this.notificationsService.sendToUserIfOrdersEnabled(order.userId, {
        title: `Pedido #${order.orderNumber}`,
        body: `Tu pedido está ${statusLabel[updateOrderDto.status] ?? updateOrderDto.status}.`,
        data: { type: 'order_status', orderId: order.id },
      });
    }

    return this.findOne(id, userId, isAdmin);
  }

  async cancel(id: UUID, userId: UUID): Promise<Record<string, unknown>> {
    const order = await this.findOneEntity(id, userId);

    // Un pedido pagado implica devolver dinero y stock: lo cancela un administrador
    if (
      order.status !== OrderStatus.PENDING ||
      order.paymentStatus === PaymentStatus.PAID
    ) {
      throw new BadRequestException(
        'Este pedido ya no se puede cancelar desde tu cuenta. Escríbenos para ayudarte.',
      );
    }

    await this.orderRepository.manager.transaction(async (manager) => {
      await this.lockUnchanged(manager, id, order.status, order.paymentStatus);
      await manager
        .getRepository(Order)
        .update({ id }, { status: OrderStatus.CANCELLED });
    });

    void this.notificationsService.sendToUserIfOrdersEnabled(userId, {
      title: `Pedido #${order.orderNumber}`,
      body: 'Tu pedido fue cancelado.',
      data: { type: 'order_status', orderId: order.id },
    });

    return this.findOne(id, userId);
  }

  private orderRows(order: Order, items: Partial<OrderItem>[]): EmailBlock {
    const discount = Number(order.discountAmount);
    return {
      type: 'rows',
      rows: [
        ...items.map(({ productName = '', sku, quantity = 0, total = 0 }) => ({
          label: productName,
          detail: `${sku} · ${quantity} ${quantity === 1 ? 'unidad' : 'unidades'}`,
          value: soles(total),
        })),
        ...(discount > 0
          ? [{ label: 'Descuento', value: `- ${soles(discount)}` }]
          : []),
        { label: 'Total sin envío', value: soles(order.total), strong: true },
      ],
    };
  }

  /** Avisa al negocio de una solicitud nueva. */
  private async notifyBusiness(
    manager: EntityManager,
    order: Order,
    items: Partial<OrderItem>[],
    customerEmail?: string,
  ): Promise<void> {
    const inbox = process.env.ORDERS_EMAIL;
    if (!inbox) {
      this.logger.warn('ORDERS_EMAIL is not configured: new order not notified');
      return;
    }

    const address = [
      order.shippingStreetAddress,
      order.shippingApartment,
      order.shippingCity,
      order.shippingStateProvince,
      order.shippingCountry,
    ].filter(Boolean);
    await this.mail.enqueue(
      `order:${order.id}:business`,
      inbox,
      `Nuevo pedido ${order.orderNumber}`,
      {
        title: `Nuevo pedido ${order.orderNumber}`,
        preview: `${order.shippingFirstName} ${order.shippingLastName} · ${soles(order.total)}`,
        blocks: [
          {
            type: 'text',
            text: 'Coordina disponibilidad, envío y pago con el cliente. Registra el costo de envío en el panel antes de confirmar el pago.',
          },
          this.orderRows(order, items),
          { type: 'divider' },
          {
            type: 'fields',
            fields: [
              {
                label: 'Cliente',
                value: `${order.shippingFirstName} ${order.shippingLastName}`,
              },
              {
                label: 'WhatsApp',
                value: order.shippingPhone || 'No indicado',
              },
              { label: 'Correo', value: customerEmail || 'No indicado' },
              { label: 'Dirección', value: address.join(', ') },
              { label: 'Notas', value: order.notes || 'Ninguna' },
            ],
          },
        ],
      },
      manager,
    );
  }

  /** Bloquea el pedido y falla si otra operación lo cambió desde que se leyó. */
  private async lockUnchanged(
    manager: EntityManager,
    id: UUID,
    status: OrderStatus,
    paymentStatus: PaymentStatus,
  ): Promise<void> {
    const current = await manager
      .getRepository(Order)
      .createQueryBuilder('order')
      .setLock('pessimistic_write')
      .where('order.id = :id', { id })
      .getOne();

    if (current?.status !== status || current.paymentStatus !== paymentStatus) {
      throw new ConflictException(
        'El pedido cambió mientras lo editabas. Vuelve a cargarlo.',
      );
    }
  }

  private async returnStock(manager: EntityManager, id: UUID): Promise<void> {
    const items = await manager
      .getRepository(OrderItem)
      .find({ where: { orderId: id } });
    for (const { variantId, quantity } of items) {
      await manager
        .getRepository(Variant)
        .increment({ id: variantId }, 'stock', quantity);
    }
  }

  async updatePaymentStatus(
    id: UUID,
    paymentStatus: PaymentStatus,
  ): Promise<Order> {
    const { savedOrder, shouldConfirmPayment } =
      await this.orderRepository.manager.transaction(async (manager) => {
        await manager.getRepository(Order).createQueryBuilder('order')
          .setLock('pessimistic_write')
          .where('order.id = :id', { id })
          .getOne();
        const order = await manager.getRepository(Order).findOne({
          where: { id },
          relations: ['items', 'user'],
        });

        if (!order) {
          throw new NotFoundException(`Order with ID ${id} not found`);
        }

        const shouldConfirmPayment =
          paymentStatus === PaymentStatus.PAID &&
          order.paymentStatus !== PaymentStatus.PAID;

        order.paymentStatus = paymentStatus;

        // Si el pago es exitoso, confirmar orden y reservar inventario una sola vez.
        if (shouldConfirmPayment) {
          for (const item of order.items) {
            const result = await manager.getRepository(Variant).decrement(
              { id: item.variantId, stock: MoreThanOrEqual(item.quantity) },
              'stock',
              item.quantity,
            );

            if (!result.affected) {
              throw new BadRequestException(
                `Not enough stock available for SKU ${item.sku}`,
              );
            }
          }
          order.status = OrderStatus.CONFIRMED;
          if (order.user?.email) {
            await this.mail.enqueue(
              `order:${order.id}:paid`,
              order.user.email,
              `Tu pedido ${order.orderNumber} está confirmado`,
              {
                title: 'Tu pedido está confirmado',
                preview: 'Recibimos tu pago.',
                blocks: [
                  { type: 'text', text: `Gracias, ${order.user.name}. Recibimos el pago de tu pedido ${order.orderNumber}. Te avisaremos por correo cuando lo enviemos.` },
                  ordersButton(),
                  contactNote('¿Alguna duda? Escríbenos a'),
                ],
              },
              manager,
            );
          }
        }

        return {
          savedOrder: await manager.getRepository(Order).save(order),
          shouldConfirmPayment,
        };
      });

    if (shouldConfirmPayment) {
      await this.shipmentsService.createForPaidOrder(savedOrder);
    }

    return savedOrder;
  }

  async confirmOfflinePayment(id: UUID): Promise<void> {
    const order = await this.orderRepository.findOne({ where: { id } });
    if (!order) throw new NotFoundException(`Order with ID ${id} not found`);
    if (order.status === OrderStatus.CANCELLED || order.status === OrderStatus.REFUNDED) {
      throw new BadRequestException('Cancelled or refunded orders cannot be paid');
    }
    if (order.paymentStatus === PaymentStatus.PAID) return;

    await this.updatePaymentStatus(id, PaymentStatus.PAID);
  }

  private async generateOrderNumber(): Promise<string> {
    const date = new Date();
    const year = date.getFullYear().toString().slice(-2);
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const day = date.getDate().toString().padStart(2, '0');
    const prefix = `ORD-${year}${month}${day}`;

    const latestOrder = await this.orderRepository.findOne({
      where: { orderNumber: Like(`${prefix}-%`) },
      order: { orderNumber: 'DESC' },
    });
    const lastSequence = latestOrder
      ? Number(latestOrder.orderNumber.split('-').at(-1))
      : 0;
    const sequence = (lastSequence + 1).toString().padStart(4, '0');

    return `${prefix}-${sequence}`;
  }

  private mapOrder(order: Order): Record<string, unknown> {
    return {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      paymentStatus: order.paymentStatus,
      subtotal: Number(order.subtotal),
      discountAmount: Number(order.discountAmount),
      shippingCost: Number(order.shippingCost),
      taxAmount: Number(order.taxAmount),
      total: Number(order.total),
      couponCode: order.couponCode,
      trackingNumber: order.trackingNumber,
      shippedAt: order.shippedAt,
      deliveredAt: order.deliveredAt,
      shipment: order.shipment
        ? {
            id: order.shipment.id,
            status: order.shipment.status,
            courier: order.shipment.courier,
            trackingNumber: order.shipment.trackingNumber,
            shippedAt: order.shipment.shippedAt,
            deliveredAt: order.shipment.deliveredAt,
          }
        : null,
      notes: order.notes,
      shippingAddress: {
        firstName: order.shippingFirstName,
        lastName: order.shippingLastName,
        streetAddress: order.shippingStreetAddress,
        apartment: order.shippingApartment,
        city: order.shippingCity,
        stateProvince: order.shippingStateProvince,
        postalCode: order.shippingPostalCode,
        country: order.shippingCountry,
        phone: order.shippingPhone,
      },
      billingAddress: {
        firstName: order.billingFirstName,
        lastName: order.billingLastName,
        streetAddress: order.billingStreetAddress,
        apartment: order.billingApartment,
        city: order.billingCity,
        stateProvince: order.billingStateProvince,
        postalCode: order.billingPostalCode,
        country: order.billingCountry,
        phone: order.billingPhone,
      },
      user: order.user
        ? {
            id: order.user.id,
            name: order.user.name,
            lastName: order.user.lastName,
            email: order.user.email,
          }
        : null,
      items: (order.items ?? []).map((item) => ({
        id: item.id,
        productName: item.productName,
        sku: item.sku,
        quantity: item.quantity,
        unitPrice: Number(item.unitPrice),
        subtotal: Number(item.subtotal),
        discount: Number(item.discount),
        total: Number(item.total),
        variant: item.variant
          ? {
              id: item.variant.id,
              sku: item.variant.sku,
            }
          : null,
      })),
    };
  }
}
