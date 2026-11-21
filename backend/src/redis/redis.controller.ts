import { Controller, Get } from '@nestjs/common';

import { RedisService } from './redis.service.js';

@Controller('redis')
export class RedisController {
  constructor(private readonly redisService: RedisService) {}

  @Get('test')
  async testConnection() {
    const ping = await this.redisService.ping();

    const key = 'cargoflow:setup:test';
    const value = 'Redis connection works!';

    await this.redisService.set(key, value);

    const storedValue = await this.redisService.get(key);

    return {
      ping,
      storedValue,
      connected: ping === 'PONG' && storedValue === value,
    };
  }
}