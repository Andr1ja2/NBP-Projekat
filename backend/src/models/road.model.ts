export interface Road {
  id: string;
  fromCityId: string;
  toCityId: string;
  distanceKm: number;
  travelTimeMin: number;
  maxLoadKg: number;
  active: boolean;
}