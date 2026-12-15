import { Module } from '@nestjs/common';

import { Neo4jModule } from '../database/neo4j/neo4j.module.js';
import { RedisModule } from '../redis/redis.module.js';

import { RoutingController } from './routing.controller.js';
import { RoutingService } from './routing.service.js';

@Module({
  imports: [Neo4jModule, RedisModule],
  controllers: [RoutingController],
  providers: [RoutingService],
})
export class RoutingModule {}