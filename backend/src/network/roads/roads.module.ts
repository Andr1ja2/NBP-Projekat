import { Module } from '@nestjs/common';

import { Neo4jModule } from '../../database/neo4j/neo4j.module.js';

import { RoadsController } from './roads.controller.js';
import { RoadsService } from './roads.service.js';

@Module({
  imports: [Neo4jModule],
  controllers: [RoadsController],
  providers: [RoadsService],
  exports: [RoadsService],
})
export class RoadsModule {}