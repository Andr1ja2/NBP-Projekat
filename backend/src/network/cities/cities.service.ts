import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';

import { Neo4jService } from '../../database/neo4j/neo4j.service.js';
import { RedisService } from '../../redis/redis.service.js';
import { City } from '../../models/city.model.js';

@Injectable()
export class CitiesService {
  constructor(
    private readonly neo4jService: Neo4jService,
    private readonly redisService: RedisService
  ) {}

  // Pronalazenje svih gradova, uz opcioni filter po regionu
  async findAll(region?: string): Promise<City[]> {
    const query = `
      MATCH (c:City)
      WHERE $region IS NULL OR c.region = $region
      RETURN
        c.id AS id,
        c.name AS name,
        c.region AS region
      ORDER BY c.name
    `;

    const records = await this.neo4jService.runQuery(query, {
      region: region?.trim() || null,
    });

    return records as City[];
  }

  // Pronalazenje jednog grada
  async findOne(id: string): Promise<City> {
    const query = `
      MATCH (c:City {id: $id})
      RETURN
        c.id AS id,
        c.name AS name,
        c.region AS region
    `;

    const records = await this.neo4jService.runQuery(query, { id });

    if (records.length === 0) {
      throw new NotFoundException(`City with ID ${id} not found.`);
    }

    return records[0] as City;
  }

  // Dodavanje novog grada
  async create(city: City): Promise<City> {
    if (
      !city ||
      typeof city.id !== 'string' ||
      typeof city.name !== 'string' ||
      typeof city.region !== 'string' ||
      !city.id.trim() ||
      !city.name.trim() ||
      !city.region.trim()
    ) {
      throw new BadRequestException(
        'City ID, name and region are required.',
      );
    }

    const newCity: City = {
      id: city.id.trim(),
      name: city.name.trim(),
      region: city.region.trim(),
    };

    const query = `
      CREATE (c:City {
        id: $id,
        name: $name,
        region: $region
      })
      RETURN
        c.id AS id,
        c.name AS name,
        c.region AS region
    `;

    try {
      const records = await this.neo4jService.runQuery(query, {
        id: newCity.id,
        name: newCity.name,
        region: newCity.region
      });

      // Kada se doda novi grad kesirane rute postaju nevalidne
      await this.redisService.clearRouteCache();

      return records[0] as City;
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'Neo.ClientError.Schema.ConstraintValidationFailed'
      ) {
        throw new ConflictException(
          `City with ID ${newCity.id} already exists.`,
        );
      }

      throw error;
    }
  }

  // Izmena postojeceg grada
  async update(
    id: string,
    updates: Partial<Pick<City, 'name' | 'region'>>,
  ): Promise<City> {
    if (
      !updates ||
      (
        updates.name === undefined &&
        updates.region === undefined
      )
    ) {
      throw new BadRequestException(
        'At least one field (name or region) must be provided.',
      );
    }

    if (
      updates.name !== undefined &&
      (typeof updates.name !== 'string' || !updates.name.trim())
    ) {
      throw new BadRequestException('City name cannot be empty.');
    }

    if (
      updates.region !== undefined &&
      (typeof updates.region !== 'string' || !updates.region.trim())
    ) {
      throw new BadRequestException('City region cannot be empty.');
    }

    const query = `
      MATCH (c:City {id: $id})
      SET
        c.name = coalesce($name, c.name),
        c.region = coalesce($region, c.region)
      RETURN
        c.id AS id,
        c.name AS name,
        c.region AS region
    `;

    const records = await this.neo4jService.runQuery(query, {
      id,
      name: updates.name?.trim() ?? null,
      region: updates.region?.trim() ?? null,
    });

    if (records.length === 0) {
      throw new NotFoundException(`City with ID ${id} not found.`);
    }

    // Kada se izmene podaci o gradu kesirane rute postaju nevalidne
    await this.redisService.clearRouteCache();
    
    return records[0] as City;
  }

  // Brisanje grada
  async remove(id: string): Promise<{ message: string }> {
    const checkQuery = `
      MATCH (c:City {id: $id})
      OPTIONAL MATCH (c)-[r:ROAD_TO]-()
      WITH c, count(r) AS roadCount
      RETURN c.id AS id, roadCount > 0 AS hasRoads
    `;

    const records = await this.neo4jService.runQuery(
      checkQuery,
      { id },
    );

    if (records.length === 0) {
      throw new NotFoundException(`City with ID ${id} not found.`);
    }

    if (records[0].hasRoads) {
      throw new ConflictException(
        `City ${id} cannot be deleted because it has road connections.`,
      );
    }

    const deleteQuery = `
      MATCH (c:City {id: $id})
      DELETE c
      RETURN $id AS id
    `;

    await this.neo4jService.runQuery(deleteQuery, { id });

    // Kada se obrise grad kesirane rute postaju nevalidne
    await this.redisService.clearRouteCache();

    return {
      message: `City ${id} successfully deleted.`,
    };
  }
}
