
import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import neo4j, { Driver } from 'neo4j-driver';

@Injectable()
export class Neo4jService implements OnModuleInit, OnModuleDestroy {
  private driver!: Driver;
  private readonly logger = new Logger(Neo4jService.name);

  constructor(private readonly configService: ConfigService) {}

  async onModuleInit() {
    const uri = this.configService.get<string>('NEO4J_URI');
    const username = this.configService.get<string>('NEO4J_USER');
    const password = this.configService.get<string>('NEO4J_PASSWORD');

    if (!uri || !username || !password) {
      throw new Error('Missing Neo4j configuration!');
    }

    this.driver = neo4j.driver(
      uri,
      neo4j.auth.basic(username, password),
    );

    await this.driver.verifyConnectivity();

    this.logger.log('Successfully connected to Neo4j!');
  }

  async runQuery(
    query: string,
    parameters: Record<string, unknown> = {},
  ) {
    const session = this.driver.session({
      database: 'neo4j',
    });

    try {
      const result = await session.run(query, parameters);

      return result.records.map((record) => record.toObject());
    } finally {
      await session.close();
    }
  }

  async onModuleDestroy() {
    if (this.driver) {
      await this.driver.close();
      this.logger.log('Neo4j connection closed.');
    }
  }
}
