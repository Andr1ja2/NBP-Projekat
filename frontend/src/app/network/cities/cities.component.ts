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

  searchTerm = '';
  selectedRegion = '';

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

  onSearchChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.searchTerm = input.value;
  }

  onRegionChange(event: Event): void {
    const select = event.target as HTMLSelectElement;
    this.selectedRegion = select.value;
  }

  get regions(): string[] {
    return [...new Set(this.cities.map((city) => city.region))]
      .sort((a, b) => a.localeCompare(b, 'sr'));
  }

  // Vraca gradove koji odgovaraju zadatim filterima.
  get filteredCities(): City[] {
    const search = this.searchTerm.trim().toLocaleLowerCase('sr');

    return this.cities.filter((city) => {
      const matchesSearch =
        city.name.toLocaleLowerCase('sr').includes(search) ||
        city.id.toLocaleLowerCase('sr').includes(search);

      const matchesRegion =
        !this.selectedRegion || city.region === this.selectedRegion;

      return matchesSearch && matchesRegion;
    });
  }
}