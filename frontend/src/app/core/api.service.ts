import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  BomLine, CreateOrder, Item, MrpRun, MrpRunResponse, OrderStatus, PlannedOrder, SalesOrder, UpsertItem,
} from './models';

/** All calls go through the API gateway (proxied at /api). */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);

  // Inventory
  items(search = ''): Observable<Item[]> {
    const params = search ? new HttpParams().set('search', search) : undefined;
    return this.http.get<Item[]>('/api/items', { params });
  }
  createItem(item: UpsertItem): Observable<Item> { return this.http.post<Item>('/api/items', item); }
  updateItem(id: number, item: UpsertItem): Observable<Item> { return this.http.put<Item>(`/api/items/${id}`, item); }
  deleteItem(id: number): Observable<void> { return this.http.delete<void>(`/api/items/${id}`); }
  adjustStock(id: number, quantity: number, reason: string): Observable<Item> {
    return this.http.post<Item>(`/api/items/${id}/stock-adjustments`, { quantity, reason });
  }
  bom(id: number): Observable<BomLine[]> { return this.http.get<BomLine[]>(`/api/items/${id}/bom`); }
  addBomLine(id: number, childItemId: number, quantityPer: number): Observable<BomLine> {
    return this.http.post<BomLine>(`/api/items/${id}/bom`, { childItemId, quantityPer });
  }
  removeBomLine(id: number, lineId: number): Observable<void> {
    return this.http.delete<void>(`/api/items/${id}/bom/${lineId}`);
  }

  // Orders
  orders(status?: OrderStatus): Observable<SalesOrder[]> {
    const params = status ? new HttpParams().set('status', status) : undefined;
    return this.http.get<SalesOrder[]>('/api/orders', { params });
  }
  createOrder(order: CreateOrder): Observable<SalesOrder> { return this.http.post<SalesOrder>('/api/orders', order); }
  cancelOrder(id: string): Observable<SalesOrder> { return this.http.post<SalesOrder>(`/api/orders/${id}/cancel`, {}); }

  // Planning
  plannedOrders(lateOnly = false): Observable<PlannedOrder[]> {
    const params = lateOnly ? new HttpParams().set('lateOnly', true) : undefined;
    return this.http.get<PlannedOrder[]>('/api/planned-orders', { params });
  }
  runs(): Observable<MrpRun[]> { return this.http.get<MrpRun[]>('/api/mrp/runs'); }
  runMrp(): Observable<MrpRunResponse> { return this.http.post<MrpRunResponse>('/api/mrp/run', {}); }
}
