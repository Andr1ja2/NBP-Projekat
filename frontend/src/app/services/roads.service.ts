import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

import { Road } from '../models/road.model';

@Injectable({
  providedIn: 'root',
})
export class RoadsService {
  private readonly apiUrl = 'http://localhost:3000/roads';

  constructor(private readonly http: HttpClient) {}

  getRoads(cityId?: string): Observable<Road[]> {
    let params = new HttpParams();

    if (cityId) {
      params = params.set('cityId', cityId);
    }

    return this.http.get<Road[]>(this.apiUrl, { params });
  }

  createRoad(road: Omit<Road, 'id'>): Observable<Road> {
    return this.http.post<Road>(this.apiUrl, road);
  }

  updateRoad(
    id: string,
    updates: Partial<Pick<Road, 'distanceKm' | 'maxLoadKg' | 'active'>>,
  ): Observable<Road> {
    return this.http.patch<Road>(`${this.apiUrl}/${encodeURIComponent(id)}`, updates);
  }

  deleteRoad(id: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.apiUrl}/${encodeURIComponent(id)}`);
  }
}
