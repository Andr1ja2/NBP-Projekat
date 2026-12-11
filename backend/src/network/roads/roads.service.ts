import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  InternalServerErrorException,
} from '@nestjs/common';

import { Neo4jService } from '../../database/neo4j/neo4j.service.js';
import { Road } from '../../models/road.model.js';

@Injectable()
export class RoadsService {
  constructor(private readonly neo4jService: Neo4jService) {}

  // Konverzija Neo4j Integer vrednosti u JavaScript number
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

  // Konverzija rezultata Neo4j upita u Road model
  private mapRoad(record: Record<string, unknown>): Road {
    return {
      id: String(record.id),
      fromCityId: String(record.fromCityId),
      toCityId: String(record.toCityId),
      distanceKm: this.toNumber(record.distanceKm),
      travelTimeMin: this.toNumber(record.travelTimeMin),
      maxLoadKg: this.toNumber(record.maxLoadKg),
      active: record.active === true,
    };
  }

  // Pronalazenje svih putnih veza
  async findAll(): Promise<Road[]> {
    const query = `
      MATCH (from:City)-[r:ROAD_TO]->(to:City)
      RETURN
        r.id AS id,
        from.id AS fromCityId,
        to.id AS toCityId,
        r.distanceKm AS distanceKm,
        r.travelTimeMin AS travelTimeMin,
        r.maxLoadKg AS maxLoadKg,
        r.active AS active
      ORDER BY fromCityId, toCityId
    `;

    const records = await this.neo4jService.runQuery(query);

    return records.map((record) => this.mapRoad(record));
  }

  // Pronalazenje jedne putne veze prema ID-u
  async findOne(id: string): Promise<Road> {
    const query = `
      MATCH (from:City)-[r:ROAD_TO]->(to:City)
      WHERE r.id = $id
      RETURN
        r.id AS id,
        from.id AS fromCityId,
        to.id AS toCityId,
        r.distanceKm AS distanceKm,
        r.travelTimeMin AS travelTimeMin,
        r.maxLoadKg AS maxLoadKg,
        r.active AS active
      LIMIT 1
    `;

    const records = await this.neo4jService.runQuery(query, { id });

    if (records.length === 0) {
      throw new NotFoundException(
        `Road with ID ${id} not found.`,
      );
    }

    return this.mapRoad(records[0]);
  }

  // Pronalazenje svih putnih veza povezanih sa gradom
  async findByCity(cityId: string): Promise<Road[]> {
    const cityRecords = await this.neo4jService.runQuery(
      `
        MATCH (c:City {id: $cityId})
        RETURN c.id AS id
      `,
      { cityId },
    );

    if (cityRecords.length === 0) {
      throw new NotFoundException(
        `City with ID ${cityId} not found.`,
      );
    }

    const query = `
      MATCH (from:City)-[r:ROAD_TO]->(to:City)
      WHERE from.id = $cityId OR to.id = $cityId
      RETURN
        r.id AS id,
        from.id AS fromCityId,
        to.id AS toCityId,
        r.distanceKm AS distanceKm,
        r.travelTimeMin AS travelTimeMin,
        r.maxLoadKg AS maxLoadKg,
        r.active AS active
      ORDER BY fromCityId, toCityId
    `;

    const records = await this.neo4jService.runQuery(query, {
      cityId,
    });

    return records.map((record) => this.mapRoad(record));
  }

  // Kreiranje nove usmerene putne veze
  async create(road: Road): Promise<Road> {
    if (
      !road ||
      typeof road.id !== 'string' ||
      typeof road.fromCityId !== 'string' ||
      typeof road.toCityId !== 'string' ||
      typeof road.distanceKm !== 'number' ||
      typeof road.travelTimeMin !== 'number' ||
      typeof road.maxLoadKg !== 'number' ||
      typeof road.active !== 'boolean' ||
      !road.id.trim() ||
      !road.fromCityId.trim() ||
      !road.toCityId.trim()
    ) {
      throw new BadRequestException(
        'All road fields must be provided with valid types.',
      );
    }

    if (
      !Number.isFinite(road.distanceKm) ||
      !Number.isFinite(road.travelTimeMin) ||
      !Number.isFinite(road.maxLoadKg) ||
      road.distanceKm <= 0 ||
      road.travelTimeMin <= 0 ||
      road.maxLoadKg <= 0
    ) {
      throw new BadRequestException(
        'Distance, travel time and maximum load must be positive numbers.',
      );
    }

    const newRoad: Road = {
      id: road.id.trim(),
      fromCityId: road.fromCityId.trim(),
      toCityId: road.toCityId.trim(),
      distanceKm: road.distanceKm,
      travelTimeMin: road.travelTimeMin,
      maxLoadKg: road.maxLoadKg,
      active: road.active,
    };

    if (newRoad.fromCityId === newRoad.toCityId) {
      throw new BadRequestException(
        'A road cannot connect a city to itself.',
      );
    }

    // Provera da li oba grada postoje
    const cityRecords = await this.neo4jService.runQuery(
      `
        MATCH (from:City {id: $fromCityId})
        MATCH (to:City {id: $toCityId})
        RETURN from.id AS fromCityId, to.id AS toCityId
      `,
      {
        fromCityId: newRoad.fromCityId,
        toCityId: newRoad.toCityId,
      },
    );

    if (cityRecords.length === 0) {
      throw new NotFoundException(
        'One or both cities do not exist.',
      );
    }

    // Provera jedinstvenosti ID-a putne veze
    const existingRecords = await this.neo4jService.runQuery(
      `
        MATCH ()-[r:ROAD_TO {id: $id}]->()
        RETURN r.id AS id
        LIMIT 1
      `,
      { id: newRoad.id },
    );

    if (existingRecords.length > 0) {
      throw new ConflictException(
        `Road with ID ${newRoad.id} already exists.`,
      );
    }

    // Kreiranje veze u Neo4j-u
    const query = `
      MATCH (from:City {id: $fromCityId})
      MATCH (to:City {id: $toCityId})
      CREATE (from)-[r:ROAD_TO {
        id: $id,
        distanceKm: $distanceKm,
        travelTimeMin: $travelTimeMin,
        maxLoadKg: $maxLoadKg,
        active: $active
      }]->(to)
      RETURN
        r.id AS id,
        from.id AS fromCityId,
        to.id AS toCityId,
        r.distanceKm AS distanceKm,
        r.travelTimeMin AS travelTimeMin,
        r.maxLoadKg AS maxLoadKg,
        r.active AS active
    `;

    const records = await this.neo4jService.runQuery(query, {
      id: newRoad.id,
      fromCityId: newRoad.fromCityId,
      toCityId: newRoad.toCityId,
      distanceKm: newRoad.distanceKm,
      travelTimeMin: newRoad.travelTimeMin,
      maxLoadKg: newRoad.maxLoadKg,
      active: newRoad.active,
    });

    if (records.length === 0) {
      throw new NotFoundException(
        'Could not create road because one or both cities were not found.',
      );
    }

    return this.mapRoad(records[0]);
  }

  // Izmena karakteristika postojece putne veze
  async update(
    id: string,
    updates: Partial<
      Pick<
        Road,
        'distanceKm' | 'travelTimeMin' | 'maxLoadKg' | 'active'
      >
    >,
  ): Promise<Road> {
    if (
      !updates ||
      Object.keys(updates).length === 0
    ) {
      throw new BadRequestException(
        'At least one road field must be provided.',
      );
    }

    if (
      updates.distanceKm !== undefined &&
      (!Number.isFinite(updates.distanceKm) || updates.distanceKm <= 0)
    ) {
      throw new BadRequestException(
        'Distance must be a positive number.',
      );
    }

    if (
      updates.travelTimeMin !== undefined &&
      (!Number.isFinite(updates.travelTimeMin) || updates.travelTimeMin <= 0)
    ) {
      throw new BadRequestException(
        'Travel time must be a positive number.',
      );
    }

    if (
      updates.maxLoadKg !== undefined &&
      (!Number.isFinite(updates.maxLoadKg) || updates.maxLoadKg <= 0)
    ) {
      throw new BadRequestException(
        'Maximum load must be a positive number.',
      );
    }

    if (
      updates.active !== undefined &&
      typeof updates.active !== 'boolean'
    ) {
      throw new BadRequestException(
        'Active must be a boolean value.',
      );
    }

    const query = `
      MATCH (from:City)-[r:ROAD_TO {id: $id}]->(to:City)
      WITH from, r, to
      LIMIT 1
      SET
        r.distanceKm = coalesce($distanceKm, r.distanceKm),
        r.travelTimeMin = coalesce($travelTimeMin, r.travelTimeMin),
        r.maxLoadKg = coalesce($maxLoadKg, r.maxLoadKg),
        r.active = coalesce($active, r.active)
      RETURN
        r.id AS id,
        from.id AS fromCityId,
        to.id AS toCityId,
        r.distanceKm AS distanceKm,
        r.travelTimeMin AS travelTimeMin,
        r.maxLoadKg AS maxLoadKg,
        r.active AS active
    `;

    const records = await this.neo4jService.runQuery(query, {
      id,
      distanceKm: updates.distanceKm ?? null,
      travelTimeMin: updates.travelTimeMin ?? null,
      maxLoadKg: updates.maxLoadKg ?? null,
      active: updates.active ?? null,
    });

    if (records.length === 0) {
      throw new NotFoundException(
        `Road with ID ${id} not found.`,
      );
    }

    return this.mapRoad(records[0]);
  }

  // Brisanje jedne usmerene putne veze
  async remove(id: string): Promise<{ message: string }> {
    const query = `
      MATCH ()-[r:ROAD_TO {id: $id}]->()
      WITH r
      LIMIT 1
      DELETE r
      RETURN $id AS id
    `;

    const records = await this.neo4jService.runQuery(query, { id });

    if (records.length === 0) {
      throw new NotFoundException(
        `Road with ID ${id} not found.`,
      );
    }

    return {
      message: `Road ${id} successfully deleted.`,
    };
  }
}
