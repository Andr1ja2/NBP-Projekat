import {
  Component,
  OnInit,
  ChangeDetectorRef,
} from '@angular/core';

import { CitiesService } from '../../services/cities.service';
import { City } from '../../models/city.model';

@Component({
  selector: 'app-cities',
  standalone: true,
  templateUrl: './cities.component.html',
  styleUrl: './cities.component.css',
})
export class CitiesComponent implements OnInit {
  cities: City[] = [];

  isLoading = true;
  errorMessage = '';

  constructor(
    private readonly citiesService: CitiesService,
    private readonly changeDetectorRef: ChangeDetectorRef,
    ) {}

  ngOnInit(): void {
    this.loadCities();
  }

  loadCities(): void {
    this.isLoading = true;
    this.errorMessage = '';

    this.citiesService.getCities().subscribe({
      next: (cities) => {
        this.cities = cities;
        this.isLoading = false;

        this.changeDetectorRef.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Error loading cities:', error);

        this.errorMessage = 'Gradovi trenutno nisu mogli da se učitaju.';
        this.isLoading = false;

        this.changeDetectorRef.markForCheck();
      },
    });
  }
}