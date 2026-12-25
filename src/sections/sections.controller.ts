import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Put,
  Delete,
  Query,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { SectionsService } from './sections.service';
import { CreateSectionDto } from './dto/create-section.dto';
import { UpdateSectionDto } from './dto/update-section.dto';
import { CreateSectionItemDto } from './dto/create-section-item.dto';
import { UpdateSectionItemDto } from './dto/update-section-item.dto';
import { PaginationDto } from '../common/dto/pagination.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RoleName } from '../roles/entities/role.entity';
import { type UUID } from 'crypto';

@ApiTags('sections')
@Controller('sections')
export class SectionsController {
  constructor(private readonly sectionsService: SectionsService) {}

  // SECTIONS endpoints
  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleName.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a new section (Admin only)' })
  create(@Body() createSectionDto: CreateSectionDto) {
    return this.sectionsService.createSection(createSectionDto);
  }

  @Get()
  @ApiOperation({ summary: 'Get all sections with pagination' })
  findAll(@Query() paginationDto: PaginationDto) {
    return this.sectionsService.findAllSections(paginationDto);
  }

  @Get('active')
  @ApiOperation({ summary: 'Get all active sections (for frontend)' })
  findAllActive() {
    return this.sectionsService.findAllSectionsActive();
  }

  @Get('slug/:slug')
  @ApiOperation({ summary: 'Get section by slug' })
  findBySlug(@Param('slug') slug: string) {
    return this.sectionsService.findSectionBySlug(slug);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get section by ID' })
  findOne(@Param('id', ParseUUIDPipe) id: UUID) {
    return this.sectionsService.findSectionById(id);
  }

  @Put(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleName.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update section (Admin only)' })
  update(
    @Param('id', ParseUUIDPipe) id: UUID,
    @Body() updateSectionDto: UpdateSectionDto,
  ) {
    return this.sectionsService.updateSection(id, updateSectionDto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleName.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Delete section (Admin only)' })
  remove(@Param('id', ParseUUIDPipe) id: UUID) {
    return this.sectionsService.removeSection(id);
  }

  @Post('reorder')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleName.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Reorder sections (Admin only)' })
  reorderSections(@Body() sectionIds: UUID[]) {
    return this.sectionsService.reorderSections(sectionIds);
  }

  // SECTION ITEMS endpoints
  @Post(':id/items')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleName.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create section item (Admin only)' })
  createItem(@Body() createSectionItemDto: CreateSectionItemDto) {
    return this.sectionsService.createSectionItem(createSectionItemDto);
  }

  @Get(':id/items')
  @ApiOperation({ summary: 'Get section items' })
  findAllItems(
    @Param('id', ParseUUIDPipe) id: UUID,
    @Query() paginationDto: PaginationDto,
  ) {
    return this.sectionsService.findAllSectionItems(id, paginationDto);
  }

  @Get('items/:itemId')
  @ApiOperation({ summary: 'Get section item by ID' })
  findOneItem(@Param('itemId', ParseUUIDPipe) itemId: UUID) {
    return this.sectionsService.findSectionItemById(itemId);
  }

  @Put('items/:itemId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleName.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update section item (Admin only)' })
  updateItem(
    @Param('itemId', ParseUUIDPipe) itemId: UUID,
    @Body() updateSectionItemDto: UpdateSectionItemDto,
  ) {
    return this.sectionsService.updateSectionItem(itemId, updateSectionItemDto);
  }

  @Delete('items/:itemId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleName.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Delete section item (Admin only)' })
  removeItem(@Param('itemId', ParseUUIDPipe) itemId: UUID) {
    return this.sectionsService.removeSectionItem(itemId);
  }

  @Post('items/reorder')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleName.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Reorder section items (Admin only)' })
  reorderItems(@Body() itemIds: UUID[]) {
    return this.sectionsService.reorderSectionItems(itemIds);
  }
}
