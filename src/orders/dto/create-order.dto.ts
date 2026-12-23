import { Transform, Type } from 'class-transformer';
import {
  IsString,
  IsInt,
  IsOptional,
  IsUUID,
  IsArray,
  ValidateNested,
  Min,
  MaxLength,
  MinLength,
  Matches,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { type UUID } from 'crypto';

export class OrderItemDto {
  @ApiProperty({ example: 'uuid' })
  @IsUUID()
  variantId: UUID;

  @ApiProperty({ example: 2 })
  @IsInt()
  @Min(1)
  quantity: number;

  @ApiPropertyOptional({
    example: 'Rojo intenso',
    description: 'Customization for personalized variants',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  customization?: string;
}

export class AddressInfoDto {
  @ApiProperty({ example: 'John' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  firstName: string;

  @ApiProperty({ example: 'Doe' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  lastName: string;

  @ApiProperty({ example: '123 Main St' })
  @IsString()
  @MinLength(5)
  @MaxLength(200)
  streetAddress: string;

  @ApiPropertyOptional({ example: 'Apt 4B' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  apartment?: string;

  @ApiProperty({ example: 'New York' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  city: string;

  @ApiProperty({ example: 'NY' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  stateProvince: string;

  @ApiPropertyOptional({ example: '15074' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  postalCode?: string;

  @ApiProperty({ example: 'United States' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  country: string;

  @ApiPropertyOptional({ example: '+51 987 654 321' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value.replace(/[\s()-]/g, '') || undefined
      : value,
  )
  @IsOptional()
  @IsString()
  @Matches(/^\+?[1-9]\d{1,14}$/)
  phone?: string;
}

export class CreateOrderDto {
  @ApiProperty({ type: [OrderItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items: OrderItemDto[];

  @ApiProperty({ type: AddressInfoDto })
  @ValidateNested()
  @Type(() => AddressInfoDto)
  shippingAddress: AddressInfoDto;

  @ApiProperty({ type: AddressInfoDto })
  @ValidateNested()
  @Type(() => AddressInfoDto)
  billingAddress: AddressInfoDto;

  @ApiPropertyOptional({ example: 'SUMMER2026' })
  @IsOptional()
  @IsString()
  couponCode?: string;

  @ApiPropertyOptional({ example: 'Please deliver between 9-5' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
