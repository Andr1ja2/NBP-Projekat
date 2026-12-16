import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import { City } from '../models/city.model';

@Injectable({
  providedIn: 'root',
})
export class CitiesService {
  private readonly apiUrl = 'http://localhost:3000/cities';

  constructor(private readonly http: HttpClient) {}

  getCities(): Observable<City[]> {
    return this.http.get<City[]>(this.apiUrl);
  }
}