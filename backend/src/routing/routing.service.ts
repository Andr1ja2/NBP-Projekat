import {
  Injectable,
  BadRequestException,
  NotFoundException,
  InternalServerErrorException,
} from '@nestjs/common';

import { Neo4jService } from '../database/neo4j/neo4j.service.js';
import { RedisService } from '../redis/redis.service.js';
import type { City } from '../models/city.model.js';
import type { Road } from '../models/road.model.js';

interface DijkstraResult {
  distances: Record<string, number>;
  previousRoads: Record<string, Road>;
}

interface LoadedCities {
  cities: City[];
  cityMap: Record<string, City>;
}

interface ShortestPaths {
  distanceMatrix: number[][];
  dijkstraResults: DijkstraResult[];
}

interface OptimalOrder {
  order: number[];
  totalDistanceKm: number;
}

@Injectable()
export class RoutingService {
  private readonly maxDestinations = 10;

  constructor(
    private readonly neo4jService: Neo4jService,
    private readonly redisService: RedisService,
  ) {}

  // Pravimo jedinstven kljuc za kombinaciju polaznog grada, odredista i tezine tereta.
  private createRouteCacheKey(
    originCityId: string,
    destinationCityIds: string[],
    cargoWeightKg: number,
  ): string {
    const sortedDestinations = [...destinationCityIds].sort();

    return `route:${originCityId}:${sortedDestinations.join(',')}:${cargoWeightKg}`;
  }

  // ------------------------------------------------------------
  // 1. Priprema i provera podataka
  // ------------------------------------------------------------

  // Neo4j Integer pretvaramo u JavaScript number.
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

  // Proveravamo zahtev i normalizujemo ID-jeve gradova.
  private validateRequest(
    originCityId: string,
    destinationCityIds: string[],
    cargoWeightKg: number,
  ): { originCityId: string; destinationCityIds: string[] } {
    if (typeof originCityId !== 'string' || !originCityId.trim()) {
      throw new BadRequestException('Origin city ID is required.');
    }

    if (!Array.isArray(destinationCityIds) || destinationCityIds.length === 0) {
      throw new BadRequestException(
        'At least one destination city ID is required.',
      );
    }

    if (destinationCityIds.length > this.maxDestinations) {
      throw new BadRequestException(
        `A maximum of ${this.maxDestinations} destinations is allowed.`,
      );
    }

    if (
      typeof cargoWeightKg !== 'number' ||
      !Number.isFinite(cargoWeightKg) ||
      cargoWeightKg <= 0
    ) {
      throw new BadRequestException('Cargo weight must be a positive number.');
    }

    const normalizedOriginId = originCityId.trim();
    const normalizedDestinationIds: string[] = [];

    for (const cityId of destinationCityIds) {
      if (typeof cityId !== 'string' || !cityId.trim()) {
        throw new BadRequestException(
          'Every destination must have a valid city ID.',
        );
      }

      normalizedDestinationIds.push(cityId.trim());
    }

    if (
      new Set(normalizedDestinationIds).size !== normalizedDestinationIds.length
    ) {
      throw new BadRequestException(
        'Destination city IDs must not contain duplicates.',
      );
    }

    if (normalizedDestinationIds.includes(normalizedOriginId)) {
      throw new BadRequestException(
        'Origin city cannot also be a destination.',
      );
    }

    return {
      originCityId: normalizedOriginId,
      destinationCityIds: normalizedDestinationIds,
    };
  }

  // Ucitavamo gradove i pravimo mapu za brzo pronalazenje grada po ID-ju.
  private async loadCities(): Promise<LoadedCities> {
    const records = await this.neo4jService.runQuery(`
      MATCH (c:City)
      RETURN
        c.id AS id,
        c.name AS name,
        c.region AS region
    `);

    const cities: City[] = records.map((record) => ({
      id: String(record.id),
      name: String(record.name),
      region: String(record.region),
    }));

    const cityMap: Record<string, City> = {};

    for (const city of cities) {
      cityMap[city.id] = city;
    }

    return { cities, cityMap };
  }

  // Ucitavamo samo aktivne puteve koji mogu da podnesu zadatu tezinu tereta.
  private async loadAvailableRoads(cargoWeightKg: number): Promise<Road[]> {
    const records = await this.neo4jService.runQuery(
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

    return records.map((record) => ({
      id: String(record.id),
      fromCityId: String(record.fromCityId),
      toCityId: String(record.toCityId),
      distanceKm: this.toNumber(record.distanceKm),
      maxLoadKg: this.toNumber(record.maxLoadKg),
      active: record.active === true,
    }));
  }

  // Za svaki grad cuvamo puteve koji polaze iz njega.
  private buildGraph(cities: City[], roads: Road[]): Record<string, Road[]> {
    const graph: Record<string, Road[]> = {};

    for (const city of cities) {
      graph[city.id] = [];
    }

    // Svaki fizicki put dodajemo u graf u oba smera.
    // U Neo4j-u postoji samo jedna ROAD_TO veza za par gradova.
    for (const road of roads) {
      graph[road.fromCityId]?.push(road);

      const reverseRoad: Road = {
        ...road,
        fromCityId: road.toCityId,
        toCityId: road.fromCityId,
      };

      graph[road.toCityId]?.push(reverseRoad);
    }

    return graph;
  }

  // ------------------------------------------------------------
  // 2. Dijkstra: najkrace putanje iz jednog grada do ostalih
  // ------------------------------------------------------------

  private runDijkstra(
    startCityId: string,
    graph: Record<string, Road[]>,
    cityIds: string[],
  ): DijkstraResult {
    const distances: Record<string, number> = {};
    const previousRoads: Record<string, Road> = {};
    const visited = new Set<string>();
    const candidates: string[] = [startCityId];

    for (const cityId of cityIds) {
      distances[cityId] = Infinity;
    }

    distances[startCityId] = 0;

    while (candidates.length > 0) {
      // Biramo neobradjeni grad sa najmanjom poznatom udaljenoscu.
      let minIndex = 0;

      for (let i = 1; i < candidates.length; i++) {
        if (distances[candidates[i]] < distances[candidates[minIndex]]) {
          minIndex = i;
        }
      }

      const currentCityId = candidates.splice(minIndex, 1)[0];

      if (currentCityId === undefined || visited.has(currentCityId)) {
        continue;
      }

      visited.add(currentCityId);

      // Proveravamo sve puteve koji polaze iz trenutno obradjenog grada.
      for (const road of graph[currentCityId] ?? []) {
        const neighborCityId = road.toCityId;

        if (visited.has(neighborCityId)) {
          continue;
        }

        const newDistance = distances[currentCityId] + road.distanceKm;

        if (newDistance < distances[neighborCityId]) {
          distances[neighborCityId] = newDistance;
          previousRoads[neighborCityId] = road;

          if (!candidates.includes(neighborCityId)) {
            candidates.push(neighborCityId);
          }
        }
      }
    }

    return { distances, previousRoads };
  }

  // Iz Dijkstra rezultata izdvajamo najkrace putanje izmedju vaznih gradova.
  private calculateShortestPaths(
    terminalCityIds: string[],
    graph: Record<string, Road[]>,
    cityIds: string[],
  ): ShortestPaths {
    const distanceMatrix = Array.from({ length: terminalCityIds.length }, () =>
      Array<number>(terminalCityIds.length).fill(Infinity),
    );

    const dijkstraResults: DijkstraResult[] = [];

    for (let i = 0; i < terminalCityIds.length; i++) {
      const result = this.runDijkstra(terminalCityIds[i], graph, cityIds);

      dijkstraResults.push(result);

      for (let j = 0; j < terminalCityIds.length; j++) {
        distanceMatrix[i][j] = result.distances[terminalCityIds[j]];
      }
    }

    return { distanceMatrix, dijkstraResults };
  }

  // Kada Held-Karp odredi redosled, ovim vracamo konkretne deonice tog segmenta.
  private reconstructRoads(
    startCityId: string,
    destinationCityId: string,
    previousRoads: Record<string, Road>,
  ): Road[] {
    const routeRoads: Road[] = [];
    let currentCityId = destinationCityId;

    while (currentCityId !== startCityId) {
      const previousRoad = previousRoads[currentCityId];

      if (!previousRoad) {
        throw new InternalServerErrorException(
          'Could not reconstruct the calculated route.',
        );
      }

      routeRoads.unshift(previousRoad);
      currentCityId = previousRoad.fromCityId;
    }

    return routeRoads;
  }

  // ------------------------------------------------------------
  // 3. Held-Karp: najkraci redosled obilaska svih odredista
  // ------------------------------------------------------------

  private findOptimalDestinationOrder(
    distanceMatrix: number[][],
    destinationCount: number,
  ): OptimalOrder {
    const stateCount = 1 << destinationCount;

    // dp[mask][last] = najkraca duzina za poseceni skup i poslednje odrediste.
    const dp = Array.from({ length: stateCount }, () =>
      Array<number>(destinationCount).fill(Infinity),
    );

    // previous pamti odakle smo dosli do poslednjeg odredista u tom stanju.
    const previous = Array.from({ length: stateCount }, () =>
      Array<number>(destinationCount).fill(-1),
    );

    // Pocetna stanja: od polaznog grada direktno do svakog pojedinacnog odredista.
    for (let destination = 0; destination < destinationCount; destination++) {
      const distance = distanceMatrix[0][destination + 1];

      if (Number.isFinite(distance)) {
        dp[1 << destination][destination] = distance;
      }
    }

    // Prosirujemo sva moguca stanja dodavanjem jos jednog neposecenog odredista.
    for (let mask = 1; mask < stateCount; mask++) {
      for (let last = 0; last < destinationCount; last++) {
        const lastBit = 1 << last;

        // Preskacemo grad koji nije deo trenutnog skupa.
        if ((mask & lastBit) === 0) {
          continue;
        }

        const currentDistance = dp[mask][last];

        if (!Number.isFinite(currentDistance)) {
          continue;
        }

        for (let next = 0; next < destinationCount; next++) {
          const nextBit = 1 << next;

          // Ne dodajemo odrediste koje je vec poseceno.
          if ((mask & nextBit) !== 0) {
            continue;
          }

          const distanceToNext = distanceMatrix[last + 1][next + 1];

          if (!Number.isFinite(distanceToNext)) {
            continue;
          }

          const newMask = mask | nextBit;
          const newDistance = currentDistance + distanceToNext;

          // Cuvamo samo ako smo pronasli kraci redosled za novo stanje.
          if (newDistance < dp[newMask][next]) {
            dp[newMask][next] = newDistance;
            previous[newMask][next] = last;
          }
        }
      }
    }

    // Biramo najkracu rutu koja je obisla sva odredista.
    const fullMask = stateCount - 1;
    let totalDistanceKm = Infinity;
    let lastDestination = -1;

    for (let last = 0; last < destinationCount; last++) {
      if (dp[fullMask][last] < totalDistanceKm) {
        totalDistanceKm = dp[fullMask][last];
        lastDestination = last;
      }
    }

    if (lastDestination === -1 || !Number.isFinite(totalDistanceKm)) {
      throw new NotFoundException(
        'No available route exists that visits all selected destinations.',
      );
    }

    // Rekonstruisemo optimalan redosled krecuci od poslednjeg odredista unazad.
    const order: number[] = [];
    let currentMask = fullMask;
    let currentDestination = lastDestination;

    while (currentDestination !== -1) {
      order.unshift(currentDestination);

      const previousDestination = previous[currentMask][currentDestination];

      currentMask ^= 1 << currentDestination;
      currentDestination = previousDestination;
    }

    if (order.length !== destinationCount) {
      throw new InternalServerErrorException(
        'Could not reconstruct the optimal destination order.',
      );
    }

    return { order, totalDistanceKm };
  }

  // ------------------------------------------------------------
  // 4. Glavna metoda: povezuje sve korake
  // ------------------------------------------------------------

  async findShortestRoute(
    originCityId: string,
    destinationCityIds: string[],
    cargoWeightKg: number,
  ) {
    // Korak 1: Provera zahteva.
    const request = this.validateRequest(
      originCityId,
      destinationCityIds,
      cargoWeightKg,
    );

    // Proveravamo da li vec postoji kesirana ruta.
    const cacheKey = this.createRouteCacheKey(
      request.originCityId,
      request.destinationCityIds,
      cargoWeightKg,
    );

    const cachedRoute = await this.redisService.getRouteCache(cacheKey);

    if (cachedRoute) {
      return JSON.parse(cachedRoute);
    }

    // Korak 2: Ucitavanje gradova i provera da trazeni gradovi postoje.
    const { cities, cityMap } = await this.loadCities();

    if (!cityMap[request.originCityId]) {
      throw new NotFoundException(
        `Origin city ${request.originCityId} not found.`,
      );
    }

    for (const cityId of request.destinationCityIds) {
      if (!cityMap[cityId]) {
        throw new NotFoundException(`Destination city ${cityId} not found.`);
      }
    }

    // Korak 3: Ucitavanje dozvoljenih puteva i pravljenje grafa.
    const roads = await this.loadAvailableRoads(cargoWeightKg);
    const graph = this.buildGraph(cities, roads);
    const cityIds = cities.map((city) => city.id);

    // Polazni grad je uvek prvi; ostali vazni gradovi su dostavna odredista.
    const terminalCityIds = [
      request.originCityId,
      ...request.destinationCityIds,
    ];

    // Korak 4: Dijkstra racuna najkrace putanje izmedju svih vaznih gradova.
    const { distanceMatrix, dijkstraResults } = this.calculateShortestPaths(
      terminalCityIds,
      graph,
      cityIds,
    );

    // Korak 5: Held-Karp bira globalno najkraci redosled dostava.
    const { order, totalDistanceKm } = this.findOptimalDestinationOrder(
      distanceMatrix,
      request.destinationCityIds.length,
    );

    const orderedDestinationIds = order.map(
      (index) => request.destinationCityIds[index],
    );

    // Korak 6: Spajamo Dijkstra putanje prema optimalnom redosledu dostava.
    const orderedTerminalIndexes = [0, ...order.map((index) => index + 1)];
    const routeRoads: Road[] = [];
    const routeCityIds: string[] = [request.originCityId];

    for (let i = 0; i < orderedTerminalIndexes.length - 1; i++) {
      const fromIndex = orderedTerminalIndexes[i];
      const toIndex = orderedTerminalIndexes[i + 1];
      const fromCityId = terminalCityIds[fromIndex];
      const toCityId = terminalCityIds[toIndex];
      const dijkstraResult = dijkstraResults[fromIndex];

      if (
        !dijkstraResult ||
        !Number.isFinite(distanceMatrix[fromIndex][toIndex])
      ) {
        throw new InternalServerErrorException(
          'A route segment could not be reconstructed.',
        );
      }

      const segmentRoads = this.reconstructRoads(
        fromCityId,
        toCityId,
        dijkstraResult.previousRoads,
      );

      for (const road of segmentRoads) {
        routeRoads.push(road);
        routeCityIds.push(road.toCityId);
      }
    }

    // Korak 7: Kesiranje i vracanje redosleda dostava, cele putanje i ukupne kilometraze.
    const routeResult = {
      destinationOrder: orderedDestinationIds.map((cityId) => cityMap[cityId]),
      cities: routeCityIds.map((cityId) => cityMap[cityId]),
      roads: routeRoads,
      totalDistanceKm,
    };

    // Cuvamo izracunatu rutu u Redis-u.
    await this.redisService.setRouteCache(
      cacheKey,
      JSON.stringify(routeResult),
    );

    return routeResult;
  }
}
