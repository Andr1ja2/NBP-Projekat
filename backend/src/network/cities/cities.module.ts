import { Module } from '@nestjs/common';

import { Neo4jModule } from '../../database/neo4j/neo4j.module.js';

import { CitiesController } from './cities.controller.js';
import { CitiesService } from './cities.service.js';

@Module({
  imports: [Neo4jModule],
  controllers: [CitiesController],
  providers: [CitiesService],
  exports: [CitiesService],
})
export class CitiesModule {}