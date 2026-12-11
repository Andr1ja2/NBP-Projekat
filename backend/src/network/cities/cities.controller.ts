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

import { CitiesService } from './cities.service.js';
import type { City } from '../../models/city.model.js';

@Controller('cities')
export class CitiesController {
  constructor(private readonly citiesService: CitiesService) {}

  @Get()
  findAll(@Query('region') region?: string) {
    return this.citiesService.findAll(region);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.citiesService.findOne(id);
  }

  @Post()
  create(@Body() city: City) {
    return this.citiesService.create(city);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updates: Partial<Pick<City, 'name' | 'region'>>,
  ) {
    return this.citiesService.update(id, updates);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.citiesService.remove(id);
  }
}
