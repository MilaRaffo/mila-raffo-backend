import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleModule } from '@nestjs/schedule';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';

import { AppController } from './app.controller';
import { AppService } from './app.service';

// Config
import databaseConfig from './config/database.config';
import jwtConfig from './config/jwt.config';

// Modules
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { RolesModule } from './roles/roles.module';
import { ProductsModule } from './products/products.module';
import { VariantsModule } from './variants/variants.module';
import { CategoriesModule } from './categories/categories.module';
import { CharacteristicsModule } from './characteristics/characteristics.module';
import { ColorsModule } from './colors/colors.module';
import { ImagesModule } from './images/images.module';
import { PromotionsModule } from './promotions/promotions.module';
import { CouponsModule } from './coupons/coupons.module';
import { AddressesModule } from './addresses/addresses.module';
import { OrdersModule } from './orders/orders.module';
import { PaymentsModule } from './payments/payments.module';
import { ProfileModule } from './profile/profile.module';
import { SectionsModule } from './sections/sections.module';
import { CartModule } from './cart/cart.module';
import { WishlistModule } from './wishlist/wishlist.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ShipmentsModule } from './shipments/shipments.module';
import { LoggerModule } from './common/services/logger.module';
import { ClaimsModule } from './claims/claims.module';

// Common
import { getClientIp } from './common/utils/client-ip';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { HttpLoggingInterceptor } from './common/interceptors/http-logging.interceptor';
import { BusinessLogInterceptor } from './common/interceptors/business-log.interceptor';

@Module({
  imports: [
    // Configuration
    ConfigModule.forRoot({
      isGlobal: true,
      load: [databaseConfig, jwtConfig],
      envFilePath: '.env',
    }),

    // Database
    TypeOrmModule.forRootAsync({
      useFactory: () => databaseConfig(),
    }),

    // Scheduled tasks
    ScheduleModule.forRoot(),

    // Rate limiting
    ThrottlerModule.forRoot({
      throttlers: [
        {
          ttl: parseInt(process.env.THROTTLE_TTL || '60', 10) * 1000,
          limit: parseInt(process.env.THROTTLE_LIMIT || '10', 10),
        },
      ],
      getTracker: getClientIp,
      errorMessage: 'Demasiados intentos. Espera un minuto y vuelve a probar.',
    }),

    // Common modules
    LoggerModule,

    // Feature modules
    AuthModule,
    UsersModule,
    RolesModule,
    ProductsModule,
    VariantsModule,
    CategoriesModule,
    CharacteristicsModule,
    ColorsModule,
    ImagesModule,
    PromotionsModule,
    CouponsModule,
    AddressesModule,
    OrdersModule,
    PaymentsModule,
    ProfileModule,
    SectionsModule,
    CartModule,
    WishlistModule,
    NotificationsModule,
    ShipmentsModule,
    ClaimsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_FILTER,
      useClass: AllExceptionsFilter,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: LoggingInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: HttpLoggingInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: BusinessLogInterceptor,
    },
  ],
})
export class AppModule {}
