
import {
  Injectable,
  BadRequestException,
  NotFoundException,
  InternalServerErrorException,
} from '@nestjs/common';

import { Neo4jService } from '../database/neo4j/neo4j.service.js';
import type { City } from '../models/city.model.js';
import type { Road } from '../models/road.model.js';

@Injectable()
export class RoutingService {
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

  // Pronalazenje najkrace rute izmedju dva grada
  async findShortestRoute(
    originCityId: string,
    destinationCityId: string,
    cargoWeightKg: number,
  ) {
    // Provera ulaznih podataka
    if (
      typeof originCityId !== 'string' ||
      typeof destinationCityId !== 'string' ||
      !originCityId.trim() ||
      !destinationCityId.trim()
    ) {
      throw new BadRequestException(
        'Origin and destination city IDs are required.',
      );
    }

    if (
      typeof cargoWeightKg !== 'number' ||
      !Number.isFinite(cargoWeightKg) ||
      cargoWeightKg <= 0
    ) {
      throw new BadRequestException(
        'Cargo weight must be a positive number.',
      );
    }

    originCityId = originCityId.trim();
    destinationCityId = destinationCityId.trim();

    // Ucitavanje gradova
    const cityRecords = await this.neo4jService.runQuery(`
      MATCH (c:City)
      RETURN
        c.id AS id,
        c.name AS name,
        c.region AS region
    `);

    const cities: City[] = cityRecords.map((record) => ({
      id: String(record.id),
      name: String(record.name),
      region: String(record.region),
    }));

    // Provera da li gradovi postoje
    const cityMap: Record<string, City> = {};

    for (const city of cities) {
      cityMap[city.id] = city;
    }

    const originCity = cityMap[originCityId];
    const destinationCity = cityMap[destinationCityId];

    if (!originCity) {
      throw new NotFoundException(
        `Origin city ${originCityId} not found.`,
      );
    }

    if (!destinationCity) {
      throw new NotFoundException(
        `Destination city ${destinationCityId} not found.`,
      );
    }

    // Ako su pocetni i krajnji grad isti
    if (originCityId === destinationCityId) {
      return {
        cities: [originCity],
        roads: [],
        totalDistanceKm: 0,
      };
    }

    // Ucitavanje aktivnih puteva dovoljne nosivosti
    const roadRecords = await this.neo4jService.runQuery(
      `
        MATCH (from:City)-[r:ROAD_TO]->(to:City)
        WHERE r.active = true
          AND r.maxLoadKg >= $cargoWeightKg
        RETURN
          r.id AS id,
          from.id AS fromCityId,
          to.id AS toCityId,
          r.distanceKm AS distanceKm,
          r.maxLoadKg AS maxLoadKg,
          r.active AS active
      `,
      { cargoWeightKg },
    );

    const roads: Road[] = roadRecords.map((record) => ({
      id: String(record.id),
      fromCityId: String(record.fromCityId),
      toCityId: String(record.toCityId),
      distanceKm: this.toNumber(record.distanceKm),
      maxLoadKg: this.toNumber(record.maxLoadKg),
      active: record.active === true,
    }));

    // Formiranje grafa (lista puteva za svaki grad)
    const graph: Record<string, Road[]> = {};

    for (const city of cities) {
      graph[city.id] = [];
    }

    for (const road of roads) {
      graph[road.fromCityId].push(road);
    }

    // Pocetno podesavanje algoritma
    const distances: Record<string, number> = {};
    const previousRoad: Record<string, Road> = {};
    const visited = new Set<string>();
    const queue: string[] = [originCityId];

    for (const city of cities) {
      distances[city.id] = Infinity;
    }

    distances[originCityId] = 0;

    // Dijkstrin algoritam
    while (queue.length > 0) {

      // Pronalazenje grada sa najmanjom udaljenoscu
      let minIndex = 0;

      for (let i = 1; i < queue.length; i++) {
        if (
          distances[queue[i]] < distances[queue[minIndex]]
        ) {
          minIndex = i;
        }
      }

      const currentNode = queue.splice(minIndex, 1)[0];

      if (!currentNode || visited.has(currentNode)) {
        continue;
      }

      visited.add(currentNode);

      // Ako smo stigli do odredista
      if (currentNode === destinationCityId) {
        break;
      }

      // Provera puteva koji polaze iz trenutnog grada
      const neighbors = graph[currentNode];

      for (const road of neighbors) {
        const neighbor = road.toCityId;

        if (visited.has(neighbor)) {
          continue;
        }

        const newDist = distances[currentNode] + road.distanceKm;

        if (newDist < distances[neighbor]) {
          distances[neighbor] = newDist;
          previousRoad[neighbor] = road;

          // Dodavanje suseda u red ako vec nije dodat
          if (!queue.includes(neighbor)) {
            queue.push(neighbor);
          }
        }
      }
    }

    // Provera da li putanja postoji
    const totalDistanceKm = distances[destinationCityId];

    if (!Number.isFinite(totalDistanceKm)) {
      throw new NotFoundException(
        'No available route exists between the selected cities.',
      );
    }

    // Rekonstrukcija rute
    const routeRoads: Road[] = [];
    const routeCityIds: string[] = [destinationCityId];

    let currentCityId = destinationCityId;

    while (currentCityId !== originCityId) {
      const previous = previousRoad[currentCityId];

      if (!previous) {
        throw new InternalServerErrorException(
          'Could not reconstruct the calculated route.',
        );
      }

      routeRoads.unshift(previous);

      currentCityId = previous.fromCityId;
      routeCityIds.unshift(currentCityId);
    }

    const routeCities = routeCityIds.map(
      (cityId) => cityMap[cityId],
    );

    return {
      cities: routeCities,
      roads: routeRoads,
      totalDistanceKm,
    };
  }
}
