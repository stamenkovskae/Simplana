import { CdkDrag, CdkDragEnd } from '@angular/cdk/drag-drop';
import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  PLATFORM_ID,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, forkJoin, of } from 'rxjs';
import { AdvancedApi } from '../../../query/advanced-api';
import {
  CATEGORIES,
  CategoryId,
  HEALTH_PICKS,
  HOST_PICKS,
  Pick,
  REQUEST_METRIC,
  canShow,
  needsMachine,
  pickTitle,
} from '../../../query/categories';
import { COUNT } from '../../../query/compile';
import { MACHINE_METRIC, RECIPES } from '../../../query/recipes';
import { SelectComponent, SelectOption } from '../../select/select.component';
import { sameQuery } from '../../suggestions/presets';
import { QueryState, isDisabled, isUsed } from '../query-state';
import { Block, GROUPS, cssKind, label, withServices } from './blocks';

type Open = CategoryId | 'all';
const ALL = { id: 'all' as const, title: 'All simple stuff', blurb: 'Every block and ready-made chart.' };
const EVERY_PICK: Pick[] = RECIPES.map((r) => ({ recipe: r.id }));

@Component({
  selector: 'app-palette',
  imports: [CdkDrag, SelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './palette.component.css',
  templateUrl: './palette.component.html',
})
export class PaletteComponent {
  protected readonly state = inject(QueryState);
  private readonly injector = inject(Injector);
  private readonly back = viewChild<ElementRef<HTMLButtonElement>>('back');

  private readonly services = signal<string[]>([]);
  protected readonly groups = computed(() => withServices(GROUPS, this.services()));
  protected readonly label = label;
  protected readonly cssKind = cssKind;
  protected readonly isUsed = isUsed;
  protected readonly isDisabled = isDisabled;
  protected readonly pickTitle = pickTitle;

  private readonly have = signal<Set<string> | null>(null);
  private readonly ready = signal(false); 
  private readonly machines = signal<string[]>([]);
  protected readonly machineOptions = computed<SelectOption[]>(() =>
    this.machines().map((m) => ({ value: m, label: m })),
  );
  protected readonly machine = signal('');

  protected readonly open = signal<Open | null>(null);
  protected readonly openTitle = computed(
    () => [...CATEGORIES, ALL].find((c) => c.id === this.open())?.title ?? '',
  );

  private usable(picks: Pick[]): Pick[] {
    const have = this.have();
    if (!have) return picks;
    return picks.filter((p) => canShow(p, have) && (!needsMachine(p) || this.machines().length));
  }

  protected readonly cards = computed(() => {
    if (!this.ready()) return [];
    const have = this.have();
    const shows: Record<CategoryId, boolean> = {
      health: this.usable(HEALTH_PICKS).length > 0,
      host: this.usable(HOST_PICKS).length > 0,
      api: !have || have.has(REQUEST_METRIC),
    };
    return [...CATEGORIES.filter((c) => shows[c.id]), ALL];
  });

  protected readonly picks = computed(() => {
    const o = this.open();
    return o === 'health'
      ? this.usable(HEALTH_PICKS)
      : o === 'host'
        ? this.usable(HOST_PICKS)
        : o === 'all'
          ? this.usable(EVERY_PICK)
          : [];
  });
  protected readonly showBlocks = computed(() => this.open() === 'api' || this.open() === 'all');
  protected readonly needMachine = computed(() => this.picks().some(needsMachine));

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    const api = inject(AdvancedApi);
    const none = of({} as Record<string, string[]>);
    forkJoin({
      metrics: api.metrics(),
      requests: api.details(COUNT).pipe(catchError(() => none)),
      machines: api.details(MACHINE_METRIC).pipe(catchError(() => none)),
    })
      .pipe(takeUntilDestroyed())
      .subscribe({
        next: ({ metrics, requests, machines }) => {
          this.have.set(new Set(metrics.map((m) => m.name)));
          this.services.set(requests['job'] ?? []);
          this.machines.set(machines['instance'] ?? []);
          this.machine.set(machines['instance']?.[0] ?? '');
          this.ready.set(true);
        },
        error: () => this.ready.set(true),
      });
  }

  protected openGroup(o: Open | null) {
    this.open.set(o);
    if (o) afterNextRender(() => this.back()?.nativeElement.focus(), { injector: this.injector });
  }

  protected pick(p: Pick) {
    if ('query' in p) return this.state.load(structuredClone(p.query));
    const instance = needsMachine(p) ? this.machine() : '';
    this.state.showRecipe({ recipe: p.recipe, instance, look: 'line', rangeMinutes: 60 });
  }

  protected isOn(p: Pick): boolean {
    if ('recipe' in p) return this.state.recipe()?.recipe === p.recipe;
    const q = this.state.query();
    return !!q && sameQuery(q, p.query);
  }

  protected setMachine(m: string) {
    this.machine.set(m);
    const r = this.state.recipe();
    if (r?.instance) this.state.showRecipe({ ...r, instance: m });
  }

  protected dropped(e: CdkDragEnd, add: () => void) {
    this.state.dragging.set(false);
    const hit = document.elementFromPoint(e.dropPoint.x, e.dropPoint.y);
    if (hit?.closest('[data-canvas]')) add();
    e.source.reset(); 
  }
}
