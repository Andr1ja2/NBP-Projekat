import {
  Controller,
  Post,
  Body,
} from '@nestjs/common';

import { RoutingService } from './routing.service.js';

@Controller('routing')
export class RoutingController {
  constructor(
    private readonly routingService: RoutingService,
  ) {}

  @Post()
  findShortestRoute(
    @Body()
    request: {
      originCityId: string;
      destinationCityIds: string[];
      cargoWeightKg: number;
    },
  ) {
    return this.routingService.findShortestRoute(
      request.originCityId,
      request.destinationCityIds,
      request.cargoWeightKg,
    );
  }
}
