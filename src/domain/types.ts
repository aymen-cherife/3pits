export type Id = string;
/** Jour civil à Tunis, AAAA-MM-JJ. */
export type Day = string;
/** Tous les montants sont en millimes (1 DT = 1000), toujours entiers. */
export type Millimes = number;

export type Role = 'manager' | 'livreur' | 'comptable';
export type BrandId = 'thedate' | 'tamz';

export interface Line { p: Id; q: number }
export interface PricedLine extends Line { price: Millimes; tva: number }

export interface Product {
  id: Id; name: string; cat: string; price: Millimes; tva: number;
  sku?: string; barcode?: string; img?: string; desc?: string; ingredients?: string;
  weight?: string; shelfDays?: number; low: number; cost?: Millimes; archived?: boolean;
}

export type ClientKind = 'enseigne' | 'magasin' | 'epicerie' | 'pro';
/** commande : il appelle, on livre. depot : on laisse, il paie ce qui est vendu. direct : il achète sur place. */
export type SaleMode = 'commande' | 'depot' | 'direct';
export interface Contact { name: string; role?: string; phone?: string }
export interface Client {
  id: Id; name: string; kind: ClientKind; parent?: Id; mode: SaleMode;
  area?: string; address?: string; phone?: string; email?: string; lat?: number; lng?: number;
  contacts: Contact[]; note?: string; driverNote?: string; terms: number; mf?: string;
  prices: Record<Id, Millimes>; every?: number; img?: string; createdAt: Day; archived?: boolean;
}

export type PayMethod = 'especes' | 'cheque' | 'virement' | 'traite' | 'retenue';

export interface StopResult {
  at: string; by: Id;
  delivered: Line[];
  counted?: Line[];
  returned: (Line & { bad?: boolean })[];
  /** Ce que le client doit pour ce passage, prix figés au moment du passage. */
  sold: PricedLine[];
  paid?: { amount: Millimes; method: PayMethod };
  note?: string;
  /** Arrêts prévus avant et pas encore faits : simple remarque pour le manager. */
  ahead?: string[];
}
export interface Stop {
  id: Id; clientId: Id; date: Day; driverId?: Id; planned: Line[]; pos: number;
  /** Heure posée dans le calendrier. Sans elle, l'heure affichée est estimée d'après l'ordre de la tournée. */
  time?: string;
  promise?: string; note?: string; special?: boolean; adhoc?: boolean;
  status: 'prevu' | 'fait' | 'ferme' | 'annule';
  result?: StopResult; invoiceId?: Id;
  rest?: 'ouvert' | 'reporte' | 'abandonne'; fromId?: Id; createdAt: string;
}

export interface Van { stock: Record<Id, number>; date?: Day; loadedAt?: string }
export interface Route {
  id: string; date: Day; driverId: Id;
  loads: { at: string; lines: Line[]; paper: string }[];
  back?: { at: string; gap: Line[]; cash: Millimes; solved?: boolean };
}

export interface Material { id: Id; name: string; unit: string; stock: number; low: number; price?: Millimes; supplier?: string; archived?: boolean }
export interface Recipe { yield: number; items: { m: Id; q: number }[] }
export interface Batch { id: Id; productId: Id; q: number; date: Day; lot: string; expires?: Day }

export interface Purchase {
  id: Id; supplier: string; kind: 'matiere' | 'frais'; label?: string;
  lines: { m: Id; q: number }[]; total: Millimes; tva?: Millimes; date: Day; paid: boolean; file?: Id;
}

export interface InvoiceLine { p?: Id; label: string; q: number; price: Millimes; tva: number }
export interface Invoice {
  id: Id; type: 'facture' | 'avoir'; number?: string; clientId: Id; stopIds: Id[]; lines: InvoiceLine[];
  date: Day; due: Day; status: 'brouillon' | 'emise'; timbre: Millimes; note?: string; refId?: Id; takeStock?: boolean; sent?: { at: string; to: string }[];
}
export interface Payment {
  id: Id; clientId: Id; amount: Millimes; method: PayMethod; date: Day; invoiceId?: Id; stopId?: Id; driverId?: Id; ref?: string;
}

export type TaskKind = 'tache' | 'appel' | 'recup' | 'production';
export interface Task {
  id: Id; title: string; kind: TaskKind; date?: Day; time?: string; who?: Id; done?: string;
  clientId?: Id; productId?: Id; q?: number; supplier?: string; lines?: { m: Id; q: number }[]; note?: string;
}

export interface Memory { id: Id; text: string; at: Day; by: Id; until?: Day }
export interface Ask { id: Id; text: string; from: Id; at: string; reply?: string; ref?: string; options?: { label: string; say: string }[]; ai?: boolean; day?: Day }
export interface LogEntry { id: Id; at: string; by: Id; type: string; text: string; refs: Id[]; via?: 'jarvis'; locked?: boolean }

export interface Settings {
  recipes: boolean; timbre: Millimes; tva: number; prefix: string;
  legal: { name: string; address: string; mf: string; phone: string; email: string; rib: string };
  weekGoal?: Millimes; voice: boolean;
}

export interface State {
  brand: BrandId; settings: Settings;
  products: Record<Id, Product>; stock: Record<Id, number>;
  materials: Record<Id, Material>; recipes: Record<Id, Recipe>; batches: Batch[];
  clients: Record<Id, Client>; shelf: Record<Id, Record<Id, number>>;
  stops: Record<Id, Stop>; vans: Record<Id, Van>; routes: Record<string, Route>;
  purchases: Record<Id, Purchase>; invoices: Record<Id, Invoice>; payments: Record<Id, Payment>;
  handovers: { driverId: Id; amount: Millimes; date: Day }[];
  tasks: Record<Id, Task>; memory: Record<Id, Memory>; asks: Record<Id, Ask>;
  answers: Record<string, { at: string; choice: string; until?: Day }>;
  days: Record<Day, { at: string }>;
  counters: Record<string, number>; log: LogEntry[];
  /** Rempli par le serveur pour le livreur, qui ne reçoit pas les factures. */
  owed?: Record<Id, Millimes>;
}

export interface Action { id: Id; type: string; payload: any; at: string; by: Id; via?: 'jarvis' }

export interface User { id: Id; name: string; role: Role; brands: BrandId[]; plate?: string; phone?: string; off?: boolean }

export class DomainError extends Error {}
