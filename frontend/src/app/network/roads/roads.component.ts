import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';

import { CitiesService } from '../../services/cities.service';
import { RoadsService } from '../../services/roads.service';

import { City } from '../../models/city.model';
import { Road } from '../../models/road.model';

@Component({
  selector: 'app-roads',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './roads.component.html',
  styleUrl: './roads.component.css',
})
export class RoadsComponent implements OnInit {
  cities: City[] = [];
  roads: Road[] = [];

  selectedCityId = '';

  isLoadingCities = true;
  isLoadingRoads = true;

  cityErrorMessage = '';
  roadErrorMessage = '';

  // Podaci novog fizickog puta. ID automatski generise backend.
  newRoad: Omit<Road, 'id'> = {
    fromCityId: '',
    toCityId: '',
    distanceKm: 0,
    maxLoadKg: 0,
    active: true,
  };

  isCreatingRoad = false;
  createErrorMessage = '';
  createSuccessMessage = '';

  // Kopija puta koji trenutno menjamo.
  editingRoad: Road | null = null;
  isUpdatingRoad = false;
  updateErrorMessage = '';
  updateSuccessMessage = '';

  // ID puta koji se trenutno brise.
  deletingRoadId: string | null = null;
  deleteErrorMessage = '';
  deleteSuccessMessage = '';

  constructor(
    private readonly citiesService: CitiesService,
    private readonly roadsService: RoadsService,
    private readonly changeDetectorRef: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.loadCities();
    this.loadRoads();
  }

  // Prikazujemo ID koji ce backend automatski generisati.
  get generatedRoadId(): string {
    const { fromCityId, toCityId } = this.newRoad;

    if (!fromCityId || !toCityId || fromCityId === toCityId) {
      return '';
    }

    return [fromCityId, toCityId].sort().join('-');
  }

  // Ucitavamo gradove za izbor u filteru i formi.
  loadCities(): void {
    this.isLoadingCities = true;
    this.cityErrorMessage = '';

    this.citiesService.getCities().subscribe({
      next: (cities) => {
        this.cities = cities;
        this.isLoadingCities = false;

        this.changeDetectorRef.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Error loading cities:', error);

        this.cityErrorMessage = 'Gradovi trenutno nisu mogli da se učitaju.';
        this.isLoadingCities = false;

        this.changeDetectorRef.markForCheck();
      },
    });
  }

  // Ucitavamo sve puteve ili samo puteve povezane sa izabranim gradom.
  loadRoads(cityId?: string): void {
    this.isLoadingRoads = true;
    this.roadErrorMessage = '';

    this.roadsService.getRoads(cityId).subscribe({
      next: (roads) => {
        this.roads = roads;
        this.isLoadingRoads = false;

        this.changeDetectorRef.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Error loading roads:', error);

        this.roadErrorMessage = 'Putevi trenutno nisu mogli da se učitaju.';
        this.isLoadingRoads = false;

        this.changeDetectorRef.markForCheck();
      },
    });
  }

  // Obrada promene izabranog grada.
  onCityChange(event: Event): void {
    const select = event.target as HTMLSelectElement;

    this.selectedCityId = select.value;

    this.loadRoads(this.selectedCityId || undefined);
  }

  // Pronalazimo naziv grada na osnovu njegovog ID-a.
  getCityName(cityId: string): string {
    const city = this.cities.find((item) => item.id === cityId);

    return city ? city.name : cityId;
  }

  // Kreiranje jednog fizickog puta koji je moguce koristiti u oba smera.
  createRoad(): void {
    this.createErrorMessage = '';
    this.createSuccessMessage = '';

    if (!this.newRoad.fromCityId || !this.newRoad.toCityId) {
      this.createErrorMessage = 'Izaberi oba grada.';
      return;
    }

    if (this.newRoad.fromCityId === this.newRoad.toCityId) {
      this.createErrorMessage = 'Izaberi dva različita grada.';
      return;
    }

    if (
      !Number.isFinite(this.newRoad.distanceKm) ||
      !Number.isFinite(this.newRoad.maxLoadKg) ||
      this.newRoad.distanceKm <= 0 ||
      this.newRoad.maxLoadKg <= 0
    ) {
      this.createErrorMessage = 'Udaljenost i maksimalna nosivost moraju biti pozitivne vrednosti.';
      return;
    }

    this.isCreatingRoad = true;

    this.roadsService.createRoad(this.newRoad).subscribe({
      next: (createdRoad) => {
        this.isCreatingRoad = false;
        this.createSuccessMessage = `Put ${createdRoad.id} je uspešno dodat.`;

        this.newRoad = {
          fromCityId: '',
          toCityId: '',
          distanceKm: 0,
          maxLoadKg: 0,
          active: true,
        };

        this.loadRoads(this.selectedCityId || undefined);
        this.changeDetectorRef.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Error creating road:', error);

        this.isCreatingRoad = false;

        if (error instanceof HttpErrorResponse && error.status === 409) {
          this.createErrorMessage = 'Put između izabranih gradova već postoji.';
        } else if (error instanceof HttpErrorResponse && error.status === 404) {
          this.createErrorMessage = 'Jedan ili oba izabrana grada ne postoje.';
        } else {
          this.createErrorMessage = 'Put nije mogao biti kreiran. Proveri unete podatke.';
        }

        this.changeDetectorRef.markForCheck();
      },
    });
  }

  // Otvaramo formu sa kopijom podataka, kako se lista ne bi menjala pre cuvanja.
  startEditing(road: Road): void {
    this.editingRoad = { ...road };
    this.updateErrorMessage = '';
    this.updateSuccessMessage = '';
    this.deleteErrorMessage = '';
  }

  // Otkazujemo izmenu bez menjanja sacuvanog puta.
  cancelEditing(): void {
    this.editingRoad = null;
    this.updateErrorMessage = '';
  }

  // Cuvamo izmenjenu kilometrazu, nosivost i status puta.
  saveRoadChanges(): void {
    if (!this.editingRoad) {
      return;
    }

    this.updateErrorMessage = '';
    this.updateSuccessMessage = '';

    if (
      !Number.isFinite(this.editingRoad.distanceKm) ||
      !Number.isFinite(this.editingRoad.maxLoadKg) ||
      this.editingRoad.distanceKm <= 0 ||
      this.editingRoad.maxLoadKg <= 0
    ) {
      this.updateErrorMessage = 'Udaljenost i maksimalna nosivost moraju biti pozitivne vrednosti.';
      return;
    }

    const roadId = this.editingRoad.id;
    const updates: Partial<Pick<Road, 'distanceKm' | 'maxLoadKg' | 'active'>> = {
      distanceKm: this.editingRoad.distanceKm,
      maxLoadKg: this.editingRoad.maxLoadKg,
      active: this.editingRoad.active,
    };

    this.isUpdatingRoad = true;

    this.roadsService.updateRoad(roadId, updates).subscribe({
      next: () => {
        this.isUpdatingRoad = false;
        this.editingRoad = null;
        this.updateSuccessMessage = `Put ${roadId} je uspešno izmenjen.`;

        this.loadRoads(this.selectedCityId || undefined);
        this.changeDetectorRef.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Error updating road:', error);

        this.isUpdatingRoad = false;

        if (error instanceof HttpErrorResponse && error.status === 404) {
          this.updateErrorMessage = 'Put više ne postoji u bazi.';
        } else {
          this.updateErrorMessage = 'Put nije mogao biti izmenjen. Proveri unete podatke.';
        }

        this.changeDetectorRef.markForCheck();
      },
    });
  }

  // Brisemo ceo fizicki put; backend uklanja njegovu jedinu Neo4j relaciju.
  deleteRoad(road: Road): void {
    const confirmed = window.confirm(
      `Da li sigurno želiš da obrišeš put ${road.id} između ` +
        `${this.getCityName(road.fromCityId)} i ${this.getCityName(road.toCityId)}?`,
    );

    if (!confirmed) {
      return;
    }

    this.deleteErrorMessage = '';
    this.deleteSuccessMessage = '';
    this.deletingRoadId = road.id;

    this.roadsService.deleteRoad(road.id).subscribe({
      next: () => {
        this.deletingRoadId = null;

        if (this.editingRoad?.id === road.id) {
          this.editingRoad = null;
        }

        this.deleteSuccessMessage = `Put ${road.id} je uspešno obrisan.`;

        this.loadRoads(this.selectedCityId || undefined);
        this.changeDetectorRef.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Error deleting road:', error);

        this.deletingRoadId = null;

        if (error instanceof HttpErrorResponse && error.status === 404) {
          this.deleteErrorMessage = 'Put više ne postoji u bazi.';
        } else {
          this.deleteErrorMessage = 'Put nije mogao biti obrisan.';
        }

        this.changeDetectorRef.markForCheck();
      },
    });
  }
}
