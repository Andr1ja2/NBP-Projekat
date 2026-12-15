
import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { createClient } from 'redis';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private client!: ReturnType<typeof createClient>;

  private readonly logger = new Logger(RedisService.name);

  // Vreme trajanja kesirane rute: 24 sata
  private readonly routeCacheTtlSeconds = 24 * 60 * 60;

  constructor(private readonly configService: ConfigService) {}

  // Povezivanje sa Redis serverom pri pokretanju aplikacije
  async onModuleInit() {
    const redisUrl = this.configService.get<string>('REDIS_URL');

    if (!redisUrl) {
      throw new Error('Missing REDIS_URL configuration!');
    }

    this.client = createClient({
      url: redisUrl,
    });

    this.client.on('error', (error: Error) => {
      this.logger.error(`Redis error: ${error.message}`);
    });

    await this.client.connect();

    this.logger.log('Successfully connected to Redis!');
  }

  // PING provera konekcije
  async ping(): Promise<string> {
    return await this.client.ping();
  }

  // Upisivanje obicne vrednosti
  async set(key: string, value: string): Promise<void> {
    await this.client.set(key, value);
  }

  // Citanje obicne vrednosti
  async get(key: string): Promise<string | null> {
    return await this.client.get(key);
  }

  // Citanje kesirane rute i produzenje njenog TTL-a
  async getRouteCache(key: string): Promise<string | null> {
    return await this.client.getEx(key, {
      type: 'EX',
      value: this.routeCacheTtlSeconds,
    });
  }

  // Cuvanje rute sa TTL-om od 24 sata
  async setRouteCache(key: string, value: string): Promise<void> {
    await this.client.set(key, value, {
      expiration: {
        type: 'EX',
        value: this.routeCacheTtlSeconds,
      },
    });
  }

  // Brisanje svih kesiranih ruta
  async clearRouteCache(): Promise<void> {
    for await (const keys of this.client.scanIterator({
      MATCH: 'route:*',
      COUNT: 100,
    })) {
      if (keys.length > 0) {
        await this.client.del(keys);
      }
    }
  }

  // Zatvaranje konekcije pri gasenju aplikacije
  async onModuleDestroy() {
    if (this.client?.isOpen) {
      await this.client.close();

      this.logger.log('Redis connection closed.');
    }
  }
}
