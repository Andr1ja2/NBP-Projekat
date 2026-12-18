import { Routes } from '@angular/router';

import { CitiesComponent } from './network/cities/cities.component';
import { RoadsComponent } from './network/roads/roads.component';

export const routes: Routes = [
  {
    path: '',
    redirectTo: 'cities',
    pathMatch: 'full',
  },
  {
    path: 'cities',
    component: CitiesComponent,
  },
  {
    path: 'roads',
    component: RoadsComponent,
  },
];