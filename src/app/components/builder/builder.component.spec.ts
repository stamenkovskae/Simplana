import { TestBed } from '@angular/core/testing';
import { Observable, Subject, of } from 'rxjs';
import { vi } from 'vitest';
import { ChartQuery } from '../../query/chart-query';
import { AdvancedApi } from '../../query/advanced-api';
import { QueryApi, QueryResponse } from '../../query/query-api';
import { BuilderComponent } from './builder.component';
import { QueryState } from './query-state';

const reply = (label = 'requests'): QueryResponse => ({
  promql: 'sum (rate(x[5m]))',
  series: [
    {
      label,
      points: [
        { t: 1000, v: 1 },
        { t: 2000, v: NaN },
      ],
    },
  ],
});

describe('BuilderComponent', () => {
  let runRecipe: ReturnType<typeof vi.fn>;
  let run: ReturnType<typeof vi.fn<(q: ChartQuery) => Observable<QueryResponse>>>;
  const setup = () => {
    vi.useFakeTimers();
    run = vi.fn<(q: ChartQuery) => Observable<QueryResponse>>(() => of(reply()));
    runRecipe = vi.fn(() => of({ ...reply('CPU used'), truncated: false }));
    TestBed.configureTestingModule({
      imports: [BuilderComponent],
      providers: [
        { provide: QueryApi, useValue: { run } },
        {
          provide: AdvancedApi,
          useValue: { metrics: () => of([]), details: () => of({}), run: () => of(), runRecipe },
        },
      ],
    });
    const fixture = TestBed.createComponent(BuilderComponent);
    const state = TestBed.inject(QueryState);
    // 250ms debounce, then let rendering settle
    const settle = async () => {
      fixture.detectChanges();
      await vi.advanceTimersByTimeAsync(300);
      fixture.detectChanges();
    };
    return { fixture, state, el: fixture.nativeElement as HTMLElement, settle };
  };
  afterEach(() => vi.useRealTimers());

  it('shows the teaching empty state and does not query before a metric is picked', async () => {
    const { el, settle } = setup();
    await settle();
    expect(el.textContent).toContain('Pick what you want to see on the left');
    expect(run).not.toHaveBeenCalled();
  });

  it('queries once for a burst of changes and shows the PromQL', async () => {
    const { el, state, settle } = setup();
    await settle();
    state.add({ kind: 'metric', value: 'requests' });
    state.add({ kind: 'speed', value: 'minute' });
    await settle();
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0][0]).toMatchObject({ metric: 'requests', speed: 'minute' });
    expect(el.querySelector('canvas')).toBeTruthy();
    expect(el.querySelector('.peek code')?.textContent).toContain('sum (rate(x[5m]))');
    expect(el.querySelector('.says')?.textContent).toContain('Requests, per minute');
  });

  it('time-range buttons update rangeMinutes and re-query', async () => {
    const { el, state, settle } = setup();
    state.add({ kind: 'metric', value: 'requests' });
    await settle();
    (el.querySelectorAll('.seg button')[3] as HTMLButtonElement).click();
    await settle();
    expect(state.query()?.rangeMinutes).toBe(360);
    expect(run.mock.calls.at(-1)![0].rangeMinutes).toBe(360);
  });

  it('keeps the old chart while loading and drops a superseded request', async () => {
    const { el, fixture, state, settle } = setup();
    state.add({ kind: 'metric', value: 'requests' });
    await settle();
    const slow = new Subject<QueryResponse>();
    let unsubscribed = false;
    run.mockImplementationOnce(
      () =>
        new Observable<QueryResponse>((s) => {
          slow.subscribe(s);
          return () => (unsubscribed = true);
        }),
    );
    state.add({ kind: 'look', value: 'bars' });
    await settle();
    expect(el.querySelector('.chart-box')?.classList.contains('stale')).toBe(true);
    expect(el.querySelector('canvas')).toBeTruthy(); 
    await settle();
    expect(unsubscribed).toBe(true); 
    expect(fixture.nativeElement.querySelector('.chart-box')?.classList.contains('stale')).toBe(
      false,
    );
  });

  it('shows the error and retries', async () => {
    const { el, state, settle } = setup();
    run.mockReturnValueOnce(
      new Observable((s) => s.error(new Error("Can't reach Prometheus right now."))),
    );
    state.add({ kind: 'metric', value: 'requests' });
    await settle();
    expect(el.querySelector('[role=alert]')?.textContent).toContain("Can't reach Prometheus");
    (el.querySelector('[role=alert] button') as HTMLButtonElement).click();
    await settle();
    expect(run).toHaveBeenCalledTimes(2);
    expect(el.querySelector('[role=alert]')).toBeNull();
  });

  it('gallery pick loads the preset as the current query', async () => {
    const { el, state, settle } = setup();
    await settle();
    (el.querySelector('app-suggestions .tile') as HTMLButtonElement).click();
    await settle();
    expect(state.query()).not.toBeNull();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('shows a ready-made chart with its own words, and a built chart replaces it', async () => {
    const { el, state, settle } = setup();
    await settle();
    state.showRecipe({ recipe: 'cpu-used', instance: 'web-1', look: 'line', rangeMinutes: 60 });
    await settle();
    expect(runRecipe).toHaveBeenCalledTimes(1);
    expect(run).not.toHaveBeenCalled();
    expect(el.textContent).toContain('CPU used · web-1');
    expect(el.textContent).toContain('How busy the processors are');
    state.add({ kind: 'metric', value: 'requests' });
    await settle();
    expect(state.recipe()).toBeNull();
    expect(run).toHaveBeenCalledTimes(1);
  });

  describe('tabs', () => {
    const tabs = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('[role=tab]')];

    it('opens on Simple metrics, with Advanced metrics next to it', async () => {
      const { el, settle } = setup();
      await settle();
      expect(tabs(el).map((t) => t.textContent!.trim())).toEqual([
        'Simple metrics',
        'Advanced metrics',
      ]);
      expect(tabs(el)[0].getAttribute('aria-selected')).toBe('true');
      expect(el.textContent).toContain('Pick what you want to see on the left');
      expect(el.querySelector('app-advanced')).toBeNull();
    });

    it('clicking Advanced metrics swaps the page, clicking Simple brings it back', async () => {
      const { el, settle } = setup();
      await settle();
      tabs(el)[1].click();
      await settle();
      expect(tabs(el)[1].getAttribute('aria-selected')).toBe('true');
      expect(el.querySelector('app-advanced')).not.toBeNull();
      expect(el.textContent).not.toContain('Pick what you want to see on the left');
      tabs(el)[0].click();
      await settle();
      expect(el.textContent).toContain('Pick what you want to see on the left');
      expect(el.querySelector('app-advanced')).not.toBeNull();
      expect(el.querySelector('#panel-advanced')!.hasAttribute('hidden')).toBe(true);
      tabs(el)[1].click();
      await settle();
      expect(el.querySelector('#panel-advanced')!.hasAttribute('hidden')).toBe(false);
    });

    it('arrow keys move between the tabs', async () => {
      const { el, settle } = setup();
      await settle();
      tabs(el)[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      await settle();
      expect(tabs(el)[1].getAttribute('aria-selected')).toBe('true');
      tabs(el)[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
      await settle();
      expect(tabs(el)[0].getAttribute('aria-selected')).toBe('true');
    });

    it('Home and End jump to the first and last tab', async () => {
      const { el, settle } = setup();
      await settle();
      tabs(el)[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
      await settle();
      expect(tabs(el)[1].getAttribute('aria-selected')).toBe('true');
      tabs(el)[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
      await settle();
      expect(tabs(el)[0].getAttribute('aria-selected')).toBe('true');
    });

    it('only the open tab points at a panel that exists', async () => {
      const { el, settle } = setup();
      await settle();
      expect(tabs(el)[0].getAttribute('aria-controls')).toBe('panel-simple');
      expect(tabs(el)[1].getAttribute('aria-controls')).toBeNull();
    });
  });
});
