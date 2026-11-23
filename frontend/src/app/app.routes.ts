import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'planning' },
  { path: 'items', title: 'Items · Mini ERP', loadComponent: () => import('./pages/items.component').then(m => m.ItemsComponent) },
  { path: 'orders', title: 'Sales orders · Mini ERP', loadComponent: () => import('./pages/orders.component').then(m => m.OrdersComponent) },
  { path: 'planning', title: 'MRP · Mini ERP', loadComponent: () => import('./pages/planning.component').then(m => m.PlanningComponent) },
  { path: '**', redirectTo: 'planning' },
];
