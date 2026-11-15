import { Controller, Get } from '@nestjs/common';
import { Neo4jService } from './neo4j.service.js';

@Controller('neo4j')
export class Neo4jController {
  constructor(private readonly neo4jService: Neo4jService) {}

  @Get('test')
  async testConnection() {
    const result = await this.neo4jService.runQuery(
      'RETURN "CargoFlow is connected!" AS message',
    );

    return result;
  }
}