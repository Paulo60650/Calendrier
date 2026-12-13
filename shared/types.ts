export type Who = 'paul' | 'diane';
export type Owner = Who | 'shared';
export type Kind = 'event' | 'list' | 'item' | 'date';

/** Événement. Journée entière : start/end = "YYYY-MM-DD" (fin incluse). Sinon instants ISO UTC. */
export interface EventData {
  title: string;
  owner: Owner;
  allDay: boolean;
  start: string;
  end: string;
  place?: string;
  notes?: string;
  /** Minutes avant le début (journée entière : avant 09:00 le jour même). */
  remind: number[];
}

export interface ListData {
  name: string;
  emoji?: string;
}

export interface ItemData {
  listId: string;
  text: string;
  done: boolean;
  doneBy?: Who;
  order: number;
}

/** Anniversaire (annuel) ou compte à rebours (date unique). */
export interface DateData {
  title: string;
  kind: 'birthday' | 'countdown';
  /** "YYYY-MM-DD" (année de naissance pour un anniversaire) */
  date: string;
  who: Owner;
  /** Jours avant la date (0 = le jour même, à 09:00). */
  remindDays: number[];
}

export interface DataByKind {
  event: EventData;
  list: ListData;
  item: ItemData;
  date: DateData;
}

export interface Rec<K extends Kind = Kind> {
  id: string;
  kind: K;
  data: DataByKind[K];
  updatedAt: number;
  deleted: boolean;
}

export interface Change {
  id: string;
  kind: Kind;
  data: unknown;
  deleted?: boolean;
}

export interface SyncResponse {
  records: Rec[];
  /** Horodatage serveur à réutiliser comme « since » (moins une marge). */
  now: number;
}

export interface Me {
  who: Who;
}
