import {
  ChangeDetectionStrategy,
  Component,
  PLATFORM_ID,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  EMPTY,
  Subject,
  catchError,
  debounceTime,
  finalize,
  map,
  merge,
  switchMap,
  tap,
} from 'rxjs';
import { ChartSeries } from '../../chart/chart-series';
import { RANGES } from '../../chart/ranges';
import { describe } from '../../query/describe';
import { QueryApi } from '../../query/query-api';
import { AdvancedApi } from '../../query/advanced-api';
import { RECIPES, recipeTitle } from '../../query/recipes';
import { ChartComponent } from '../chart/chart.component';
import { AdvancedComponent } from '../advanced/advanced.component';
import { SaveDialogComponent } from './save-dialog/save-dialog.component';
import { recipeId } from '../home/recipe-id';
import { PRESETS } from '../suggestions/presets';
import { SuggestionsComponent } from '../suggestions/suggestions.component';
import { CanvasComponent } from './canvas/canvas.component';
import { PaletteComponent } from './palette/palette.component';
import { QueryState } from './query-state';

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** The builder page: blocks in, chart out. Re-queries (debounced, cancelling) whenever the query changes. */
@Component({
  selector: 'app-builder',
  imports: [
    AdvancedComponent,
    PaletteComponent,
    CanvasComponent,
    ChartComponent,
    SuggestionsComponent,
    SaveDialogComponent,
  ],
  templateUrl: './builder.component.html',
  styleUrl: './builder.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BuilderComponent {
  protected readonly state = inject(QueryState);
  private readonly api = inject(QueryApi);
  private readonly advancedApi = inject(AdvancedApi);

  protected readonly tabs = [
    { id: 'simple', label: 'Simple metrics' },
    { id: 'advanced', label: 'Advanced metrics' },
  ] as const;
  protected readonly tab = signal<'simple' | 'advanced'>('simple');
  protected readonly advancedOpened = signal(false);
  protected readonly ranges = RANGES;
  protected readonly describe = describe;

  protected readonly series = signal<ChartSeries[]>([]);
  protected readonly promql = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly loading = signal(false);
  protected readonly skeleton = computed(() => this.loading() && !this.series().length);

  protected readonly recipe = computed(() => {
    const r = this.state.recipe();
    return r && RECIPES.find((x) => x.id === r.recipe);
  });
  protected readonly current = computed(() => this.state.query() ?? this.state.recipe());

  protected readonly unit = computed(() => {
    const r = this.recipe();
    if (r) return r.unit;
    const q = this.state.query();
    if (!q) return '';
    if (q.metric === 'responseTime') return 'seconds';
    if (q.metric === 'errorRate') return '%';
    return `${q.metric} per ${q.speed ?? 'second'}`;
  });
  protected readonly title = computed(() => {
    const r = this.state.recipe();
    if (r) return recipeTitle(r);
    const q = this.state.query();
    if (!q) return '';
    if (q.metric === 'responseTime') return 'Response time';
    if (q.metric === 'errorRate') return 'Error rate';
    return cap(this.unit());
  });

  private readonly retry$ = new Subject<void>();

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    const recipe = inject(ActivatedRoute, { optional: true })?.snapshot.queryParamMap.get('recipe');
    const preset = PRESETS.find((p) => recipeId(p.name) === recipe);
    if (preset) this.state.load(structuredClone(preset.query));
    merge(
      toObservable(this.current).pipe(debounceTime(250)),
      this.retry$.pipe(map(() => this.current())),
    )
      .pipe(
        switchMap((q) => {
          if (!q) {
            this.reset(); 
            return EMPTY;
          }
          this.loading.set(true);
          this.error.set(null);
          const run$ = 'recipe' in q ? this.advancedApi.runRecipe(q) : this.api.run(q);
          return run$.pipe(
            tap((r) => {
              this.series.set(r.series);
              this.promql.set(r.promql);
            }),
            catchError((e: Error) => {
              this.series.set([]);
              this.error.set(e.message);
              return EMPTY;
            }),
            finalize(() => this.loading.set(false)),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  protected readonly savedTo = signal('');
  private readonly saveDialog = viewChild(SaveDialogComponent);

  protected selectTab(id: 'simple' | 'advanced') {
    this.tab.set(id);
    if (id === 'advanced') this.advancedOpened.set(true);
  }

  protected onTabKey(e: KeyboardEvent) {
    const last = this.tabs.length - 1;
    const here = this.tabs.findIndex((t) => t.id === this.tab());
    const to = {
      ArrowRight: (here + 1) % this.tabs.length,
      ArrowLeft: (here + last) % this.tabs.length,
      Home: 0,
      End: last,
    }[e.key];
    if (to === undefined) return;
    const next = this.tabs[to];
    this.selectTab(next.id);
    (e.currentTarget as HTMLElement).parentElement
      ?.querySelector<HTMLElement>(`#tab-${next.id}`)
      ?.focus();
  }

  protected openSave() {
    this.saveDialog()?.open();
  }

  protected setRange(rangeMinutes: number) {
    const q = this.state.query();
    const r = this.state.recipe();
    if (q) this.state.load({ ...q, rangeMinutes });
    else if (r) this.state.showRecipe({ ...r, rangeMinutes });
  }

  protected retry() {
    this.retry$.next();
  }

  private reset() {
    this.series.set([]);
    this.promql.set('');
    this.error.set(null);
    this.loading.set(false);
  }
}
