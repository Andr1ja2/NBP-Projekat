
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

    // Obavezno slušamo Redis greške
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

  // Upisivanje vrednosti
  async set(key: string, value: string): Promise<void> {
    await this.client.set(key, value);
  }

  // Čitanje vrednosti
  async get(key: string): Promise<string | null> {
    return await this.client.get(key);
  }

  // Zatvaranje konekcije pri gašenju aplikacije
  async onModuleDestroy() {
    if (this.client?.isOpen) {
      await this.client.close();

      this.logger.log('Redis connection closed.');
    }
  }
}
