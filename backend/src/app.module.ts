import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config'

import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { Neo4jModule } from './database/neo4j/neo4j.module.js';
import { RedisModule } from './redis/redis.module.js';
import { CitiesModule } from './network/cities/cities.module.js';
import { RoadsModule } from './network/roads/roads.module.js';
import { RoutingModule } from './routing/routing.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '../.env',
    }),
    Neo4jModule,
    RedisModule,
    CitiesModule,
    RoadsModule,
    RoutingModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
