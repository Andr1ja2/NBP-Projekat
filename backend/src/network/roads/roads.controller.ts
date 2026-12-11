import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Query,
  Body,
} from '@nestjs/common';

import { RoadsService } from './roads.service.js';
import type { Road } from '../../models/road.model.js';

@Controller('roads')
export class RoadsController {
  constructor(private readonly roadsService: RoadsService) {}

  @Get()
  findAll(@Query('cityId') cityId?: string) {
    if (cityId !== undefined) {
      return this.roadsService.findByCity(cityId);
    }

    return this.roadsService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.roadsService.findOne(id);
  }

  @Post()
  create(@Body() road: Road) {
    return this.roadsService.create(road);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body()
    updates: Partial<
      Pick<
        Road,
        'distanceKm' | 'travelTimeMin' | 'maxLoadKg' | 'active'
      >
    >,
  ) {
    return this.roadsService.update(id, updates);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.roadsService.remove(id);
  }
}
