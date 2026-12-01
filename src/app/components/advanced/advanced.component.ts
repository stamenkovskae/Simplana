import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  PLATFORM_ID,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  EMPTY,
  Subject,
  catchError,
  debounceTime,
  finalize,
  map,
  merge,
  of,
  switchMap,
  tap,
} from 'rxjs';
import { ChartSeries } from '../../chart/chart-series';
import { RANGES } from '../../chart/ranges';
import { AdvancedApi } from '../../query/advanced-api';
import { AdvancedQuery, HOW_BY_KIND, How, Kind, MetricInfo } from '../../query/advanced-query';
import { Look } from '../../query/chart-query';
import { describeAdvanced } from '../../query/describe-advanced';
import { explain } from '../../query/metric-glossary';
import { searchMetrics } from '../../query/search-metrics';
import { CATEGORIES, CategoryId, categoryOf } from '../../query/categories';
import { SaveDialogComponent } from '../builder/save-dialog/save-dialog.component';
import { ChartComponent } from '../chart/chart.component';
import { SelectComponent, SelectOption } from '../select/select.component';

const KIND_WORDS: Record<Kind, string> = {
  counter: 'Keeps counting up',
  gauge: 'Goes up and down',
  histogram: 'Measures sizes or times',
};
const HOW_LABEL: Record<How, string> = {
  perSecond: 'Per second',
  added: 'Added in the last 5 min',
  now: 'Right now',
  average: 'Average',
  highest: 'Highest',
  lowest: 'Lowest',
  typical: 'Typical',
  slow5: 'Slowest 5%',
  slow1: 'Slowest 1%',
};
const LOOKS: { label: string; value: Look }[] = [
  { label: 'Line', value: 'line' },
  { label: 'Area', value: 'area' },
  { label: 'Bars', value: 'bars' },
  { label: 'Big number', value: 'number' },
];

@Component({
  selector: 'app-advanced',
  imports: [ChartComponent, SaveDialogComponent, SelectComponent],
  templateUrl: './advanced.component.html',
  styleUrl: './advanced.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdvancedComponent {
  private readonly api = inject(AdvancedApi);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly ranges = RANGES;
  protected readonly looks = LOOKS;
  protected readonly kindWords = KIND_WORDS;
  protected readonly howLabel = HOW_LABEL;
  protected readonly describe = describeAdvanced;
  protected readonly emptyText =
    'No data in this time range. Try a longer time range, or check that this metric is still being collected.';
  private readonly detailSelect = viewChild<SelectComponent>('detailSelect');
  private readonly back = viewChild<ElementRef<HTMLButtonElement>>('back');
  private readonly injector = inject(Injector);

  protected readonly metrics = signal<MetricInfo[]>([]);
  protected readonly metricsError = signal<string | null>(null);
  protected readonly search = signal('');
  protected readonly group = signal<CategoryId | 'all' | null>(null);
  protected readonly groups = computed(() => {
    const count = (id: CategoryId) => this.metrics().filter((m) => categoryOf(m.name) === id).length;
    return [
      ...CATEGORIES.map((c) => ({ id: c.id, title: c.title, blurb: c.blurb, count: count(c.id) })),
      { id: 'all' as const, title: 'All metrics', blurb: 'Everything Prometheus has.', count: this.metrics().length },
    ].filter((g) => g.id === 'all' || g.count > 0);
  });
  protected readonly groupTitle = computed(
    () => this.groups().find((g) => g.id === this.group())?.title ?? '',
  );
  protected readonly shown = computed(() => {
    const g = this.group();
    const inGroup = g === 'all' ? this.metrics() : this.metrics().filter((m) => categoryOf(m.name) === g);
    return searchMetrics(inGroup, this.search());
  });

  protected readonly picked = signal<MetricInfo | null>(null);
  protected readonly how = signal<How | null>(null);
  protected readonly ways = computed(() => HOW_BY_KIND[this.picked()?.kind ?? 'gauge']);
  protected readonly details = signal<Record<string, string[]>>({});
  protected readonly detailNames = computed(() => Object.keys(this.details()));
  protected readonly detailOptions = computed<SelectOption[]>(() =>
    this.detailNames().map((d) => ({ value: d, label: d })),
  );
  protected readonly valueOptions = computed<SelectOption[]>(() =>
    (this.details()[this.pendingDetail()] ?? []).map((v) => ({ value: v, label: v })),
  );
  protected readonly splitOptions = computed<SelectOption[]>(() => [
    { value: '', label: "Don't split (one line)" },
    ...this.detailOptions(),
  ]);
  protected readonly filters = signal<AdvancedQuery['filters']>([]);
  protected readonly pendingDetail = signal('');
  protected readonly pendingValue = signal('');
  protected readonly splitBy = signal('');
  protected readonly look = signal<Look>('line');
  protected readonly rangeMinutes = signal(60);

  protected readonly query = computed<AdvancedQuery | null>(() => {
    const metric = this.picked();
    const how = this.how();
    if (!metric || !how) return null;
    const splitBy = this.splitBy();
    return {
      metric: metric.name,
      how,
      filters: this.filters(),
      ...(splitBy && { splitBy }),
      look: this.look(),
      rangeMinutes: this.rangeMinutes(),
    };
  });
  protected readonly unit = computed(() => (this.how() === 'perSecond' ? 'per second' : ''));

  protected readonly explanation = computed(() => {
    const m = this.picked();
    return m ? explain(m.name, m.help) : null;
  });
  protected readonly savedTo = signal('');
  private readonly forgetSaved = effect(() => {
    this.query();
    untracked(() => this.savedTo.set(''));
  });
  private readonly saveDialog = viewChild(SaveDialogComponent);

  protected openSave() {
    this.saveDialog()?.open();
  }

  protected readonly series = signal<ChartSeries[]>([]);
  protected readonly promql = signal('');
  protected readonly truncated = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly loading = signal(false);
  protected readonly skeleton = computed(() => this.loading() && !this.series().length);

  private readonly retry$ = new Subject<void>();

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    this.loadMetrics();

    toObservable(this.picked)
      .pipe(
        switchMap((m) => (m ? this.api.details(m.name).pipe(catchError(() => of({}))) : of({}))),
        takeUntilDestroyed(),
      )
      .subscribe((d) => this.details.set(d));

    merge(
      toObservable(this.query).pipe(debounceTime(250)),
      this.retry$.pipe(map(() => this.query())),
    )
      .pipe(
        switchMap((q) => {
          if (!q) {
            this.reset(); 
            return EMPTY;
          }
          this.loading.set(true);
          this.error.set(null);
          return this.api.run(q).pipe(
            tap((r) => {
              this.series.set(r.series);
              this.promql.set(r.promql);
              this.truncated.set(r.truncated);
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

  protected openGroup(g: CategoryId | 'all' | null) {
    this.group.set(g);
    this.search.set('');
    if (g) afterNextRender(() => this.back()?.nativeElement.focus(), { injector: this.injector });
  }

  protected loadMetrics() {
    this.metricsError.set(null);
    this.api
      .metrics()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => this.metrics.set(list),
        error: (e: Error) => this.metricsError.set(e.message),
      });
  }

  protected pick(m: MetricInfo) {
    this.picked.set(m);
    this.savedTo.set('');
    this.how.set(HOW_BY_KIND[m.kind][0]);
    this.filters.set([]);
    this.splitBy.set('');
    this.pendingDetail.set('');
    this.pendingValue.set('');
  }

  protected addFilter() {
    const detail = this.pendingDetail();
    const value = this.pendingValue();
    if (!detail || !value) return;
    this.filters.update((f) => [...f.filter((x) => x.detail !== detail), { detail, value }]);
    this.pendingDetail.set('');
    this.pendingValue.set('');
  }

  protected removeFilter(i: number) {
    this.filters.update((f) => f.filter((_, n) => n !== i));
    this.detailSelect()?.focus();
  }

  protected retry() {
    this.retry$.next();
  }

  private reset() {
    this.series.set([]);
    this.promql.set('');
    this.truncated.set(false);
    this.error.set(null);
    this.loading.set(false);
  }
}
