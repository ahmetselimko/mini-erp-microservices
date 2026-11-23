export type ItemType = 'FinishedGood' | 'SubAssembly' | 'Component' | 'RawMaterial';

export interface Item {
  id: number;
  code: string;
  name: string;
  type: ItemType;
  unit: string;
  leadTimeWeeks: number;
  lotSize: number;
  onHand: number;
  safetyStock: number;
}

export type UpsertItem = Omit<Item, 'id'>;

export interface BomLine {
  id: number;
  childItemId: number;
  childCode: string;
  childName: string;
  quantityPer: number;
  unit: string;
}

export type OrderStatus = 'Confirmed' | 'Cancelled' | 'Shipped';

export interface SalesOrder {
  id: string;
  orderNumber: string;
  customerName: string;
  itemId: number;
  itemCode: string;
  quantity: number;
  dueDate: string;
  status: OrderStatus;
  createdAtUtc: string;
}

export interface CreateOrder {
  customerName: string;
  itemId: number;
  quantity: number;
  dueDate: string;
}

export interface PlannedOrder {
  id: string;
  runId: string;
  itemId: number;
  itemCode: string;
  quantity: number;
  releaseDate: string;
  dueDate: string;
  isLate: boolean;
}

export interface MrpRun {
  id: string;
  startedAtUtc: string;
  trigger: string;
  planningStart: string;
  horizonWeeks: number;
  demandCount: number;
  plannedOrderCount: number;
  lateOrderCount: number;
  durationMs: number;
  warnings: string[];
}

export interface MrpRecord {
  itemId: number;
  itemCode: string;
  lowLevelCode: number;
  grossRequirements: number[];
  projectedAvailable: number[];
  netRequirements: number[];
  plannedReceipts: number[];
  plannedReleases: number[];
}

export interface MrpRunResponse {
  run: MrpRun;
  records: MrpRecord[];
}
