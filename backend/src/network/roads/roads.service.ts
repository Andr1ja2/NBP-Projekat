import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  InternalServerErrorException,
} from '@nestjs/common';

import { Neo4jService } from '../../database/neo4j/neo4j.service.js';
import { RedisService } from '../../redis/redis.service.js';
import { Road } from '../../models/road.model.js';

@Injectable()
export class RoadsService {
  constructor(
    private readonly neo4jService: Neo4jService,
    private readonly redisService: RedisService,
  ) {}

  // Konverzija Neo4j Integer vrednosti u JavaScript number.
  private toNumber(value: unknown): number {
    if (typeof value === 'number') {
      return value;
    }

    if (
      value !== null &&
      typeof value === 'object' &&
      'toNumber' in value &&
      typeof value.toNumber === 'function'
    ) {
      return value.toNumber();
    }

    throw new InternalServerErrorException(
      'Invalid numeric value returned from Neo4j.',
    );
  }

  // Konverzija rezultata Neo4j upita u Road model.
  private mapRoad(record: Record<string, unknown>): Road {
    return {
      id: String(record.id),
      fromCityId: String(record.fromCityId),
      toCityId: String(record.toCityId),
      distanceKm: this.toNumber(record.distanceKm),
      maxLoadKg: this.toNumber(record.maxLoadKg),
      active: record.active === true,
    };
  }

  // Pronalazenje svih fizickih puteva.
  async findAll(): Promise<Road[]> {
    const query = `
      MATCH (from:City)-[r:ROAD_TO]->(to:City)
      RETURN
        r.id AS id,
        from.id AS fromCityId,
        to.id AS toCityId,
        r.distanceKm AS distanceKm,
        r.maxLoadKg AS maxLoadKg,
        r.active AS active
      ORDER BY fromCityId, toCityId
    `;

    const records = await this.neo4jService.runQuery(query);

    return records.map((record) => this.mapRoad(record));
  }

  // Pronalazenje jednog fizickog puta prema njegovom ID-u.
  async findOne(id: string): Promise<Road> {
    const query = `
      MATCH (from:City)-[r:ROAD_TO {id: $id}]->(to:City)
      RETURN
        r.id AS id,
        from.id AS fromCityId,
        to.id AS toCityId,
        r.distanceKm AS distanceKm,
        r.maxLoadKg AS maxLoadKg,
        r.active AS active
      LIMIT 1
    `;

    const records = await this.neo4jService.runQuery(query, { id });

    if (records.length === 0) {
      throw new NotFoundException(`Road with ID ${id} not found.`);
    }

    return this.mapRoad(records[0]);
  }

  // Pronalazenje svih fizickih puteva povezanih sa gradom.
  async findByCity(cityId: string): Promise<Road[]> {
    const cityRecords = await this.neo4jService.runQuery(
      `
        MATCH (c:City {id: $cityId})
        RETURN c.id AS id
      `,
      { cityId },
    );

    if (cityRecords.length === 0) {
      throw new NotFoundException(`City with ID ${cityId} not found.`);
    }

    const query = `
      MATCH (from:City)-[r:ROAD_TO]->(to:City)
      WHERE from.id = $cityId OR to.id = $cityId
      RETURN
        r.id AS id,
        from.id AS fromCityId,
        to.id AS toCityId,
        r.distanceKm AS distanceKm,
        r.maxLoadKg AS maxLoadKg,
        r.active AS active
      ORDER BY fromCityId, toCityId
    `;

    const records = await this.neo4jService.runQuery(query, {
      cityId,
    });

    return records.map((record) => this.mapRoad(record));
  }

  // Kreiranje jednog dvosmernog fizickog puta.
  // ID i redosled gradova u bazi uvek se odredjuju sortiranim ID-jevima.
  async create(road: Omit<Road, 'id'>): Promise<Road> {
    if (
      !road ||
      typeof road.fromCityId !== 'string' ||
      typeof road.toCityId !== 'string' ||
      typeof road.distanceKm !== 'number' ||
      typeof road.maxLoadKg !== 'number' ||
      typeof road.active !== 'boolean' ||
      !road.fromCityId.trim() ||
      !road.toCityId.trim()
    ) {
      throw new BadRequestException(
        'Origin city, destination city, distance, maximum load and active status are required.',
      );
    }

    if (
      !Number.isFinite(road.distanceKm) ||
      !Number.isFinite(road.maxLoadKg) ||
      road.distanceKm <= 0 ||
      road.maxLoadKg <= 0
    ) {
      throw new BadRequestException(
        'Distance and maximum load must be positive numbers.',
      );
    }

    const [firstCityId, secondCityId] = [
      road.fromCityId.trim(),
      road.toCityId.trim(),
    ].sort();

    if (firstCityId === secondCityId) {
      throw new BadRequestException('A road cannot connect a city to itself.');
    }

    const roadId = `${firstCityId}-${secondCityId}`;

    // Proveravamo da oba grada postoje i da vec ne postoji put izmedju njih.
    // Provera je nedirekciona kako bi obuhvatila oba moguca smera.
    const pairRecords = await this.neo4jService.runQuery(
      `
        MATCH (first:City {id: $firstCityId})
        MATCH (second:City {id: $secondCityId})
        OPTIONAL MATCH (first)-[existing:ROAD_TO]-(second)
        RETURN
          first.id AS firstCityId,
          second.id AS secondCityId,
          count(existing) AS existingRoadCount
      `,
      {
        firstCityId,
        secondCityId,
      },
    );

    if (pairRecords.length === 0) {
      throw new NotFoundException('One or both cities do not exist.');
    }

    const existingRoadCount = this.toNumber(pairRecords[0].existingRoadCount);

    if (existingRoadCount > 0) {
      throw new ConflictException(
        `A road between ${firstCityId} and ${secondCityId} already exists.`,
      );
    }

    // Cuvamo samo jednu vezu u kanonskom smeru.
    // Dijkstra ce je kasnije dodati u graf u oba smera.
    const query = `
      MATCH (first:City {id: $firstCityId})
      MATCH (second:City {id: $secondCityId})
      CREATE (first)-[r:ROAD_TO {
        id: $id,
        distanceKm: $distanceKm,
        maxLoadKg: $maxLoadKg,
        active: $active
      }]->(second)
      RETURN
        r.id AS id,
        first.id AS fromCityId,
        second.id AS toCityId,
        r.distanceKm AS distanceKm,
        r.maxLoadKg AS maxLoadKg,
        r.active AS active
    `;

    let records: Record<string, unknown>[];

    try {
      records = await this.neo4jService.runQuery(query, {
        id: roadId,
        firstCityId,
        secondCityId,
        distanceKm: road.distanceKm,
        maxLoadKg: road.maxLoadKg,
        active: road.active,
      });
    } catch (error: unknown) {
      // Jedinstveni constraint dodatno stiti od istovremenih duplih zahteva.
      if (this.isConstraintViolation(error)) {
        throw new ConflictException(
          `A road between ${firstCityId} and ${secondCityId} already exists.`,
        );
      }

      throw error;
    }

    if (records.length === 0) {
      throw new NotFoundException(
        'Could not create road because one or both cities were not found.',
      );
    }

    await this.redisService.clearRouteCache();

    return this.mapRoad(records[0]);
  }

  // Provera da li je Neo4j prijavio narusavanje jedinstvenosti.
  private isConstraintViolation(error: unknown): boolean {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      typeof error.code === 'string'
    ) {
      return (
        error.code.includes('ConstraintValidationFailed') ||
        error.code.includes('ConstraintViolation')
      );
    }

    return false;
  }

  // Izmena karakteristika postojeceg fizickog puta.
  async update(
    id: string,
    updates: Partial<Pick<Road, 'distanceKm' | 'maxLoadKg' | 'active'>>,
  ): Promise<Road> {
    if (!updates || Object.keys(updates).length === 0) {
      throw new BadRequestException(
        'At least one road field must be provided.',
      );
    }

    if (
      updates.distanceKm !== undefined &&
      (!Number.isFinite(updates.distanceKm) || updates.distanceKm <= 0)
    ) {
      throw new BadRequestException('Distance must be a positive number.');
    }

    if (
      updates.maxLoadKg !== undefined &&
      (!Number.isFinite(updates.maxLoadKg) || updates.maxLoadKg <= 0)
    ) {
      throw new BadRequestException('Maximum load must be a positive number.');
    }

    if (updates.active !== undefined && typeof updates.active !== 'boolean') {
      throw new BadRequestException('Active must be a boolean value.');
    }

    const query = `
      MATCH (from:City)-[r:ROAD_TO {id: $id}]->(to:City)
      SET
        r.distanceKm = coalesce($distanceKm, r.distanceKm),
        r.maxLoadKg = coalesce($maxLoadKg, r.maxLoadKg),
        r.active = coalesce($active, r.active)
      RETURN
        r.id AS id,
        from.id AS fromCityId,
        to.id AS toCityId,
        r.distanceKm AS distanceKm,
        r.maxLoadKg AS maxLoadKg,
        r.active AS active
    `;

    const records = await this.neo4jService.runQuery(query, {
      id,
      distanceKm: updates.distanceKm ?? null,
      maxLoadKg: updates.maxLoadKg ?? null,
      active: updates.active ?? null,
    });

    if (records.length === 0) {
      throw new NotFoundException(`Road with ID ${id} not found.`);
    }

    await this.redisService.clearRouteCache();

    return this.mapRoad(records[0]);
  }

  // Brisanje jednog fizickog puta uklanja vezu u oba smera rutiranja.
  async remove(id: string): Promise<{ message: string }> {
    const query = `
      MATCH ()-[r:ROAD_TO {id: $id}]->()
      DELETE r
      RETURN $id AS id
    `;

    const records = await this.neo4jService.runQuery(query, { id });

    if (records.length === 0) {
      throw new NotFoundException(`Road with ID ${id} not found.`);
    }

    await this.redisService.clearRouteCache();

    return {
      message: `Road ${id} successfully deleted.`,
    };
  }
}
