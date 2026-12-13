export interface Road {
  id: string;
  fromCityId: string;
  toCityId: string;
  distanceKm: number;
  maxLoadKg: number;
  active: boolean;
}