import { TestBed } from '@angular/core/testing';
import { stubLocalStorage } from '../../dashboards/fake-storage';
import { DashboardStore } from '../../dashboards/dashboard-store';
import { GLOSSARY } from '../../query/metric-glossary';
import { describeAdvanced } from '../../query/describe-advanced';
import { Observable, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AdvancedQuery, MetricInfo } from '../../query/advanced-query';
import { AdvancedApi, AdvancedResponse } from '../../query/advanced-api';
import { AdvancedComponent } from './advanced.component';

const METRICS: MetricInfo[] = [
  { name: 'orders_created_total', kind: 'counter', help: 'Orders made' },
  { name: 'process_memory_usage_bytes', kind: 'gauge', help: '' },
  { name: 'request_seconds', kind: 'histogram', help: '' },
];
const reply = (extra: Partial<AdvancedResponse> = {}): AdvancedResponse => ({
  promql: 'sum (up)',
  truncated: false,
  series: [
    {
      label: 'a',
      points: [
        { t: 1000, v: 1 },
        { t: 2000, v: 2 },
      ],
    },
  ],
  ...extra,
});

describe('AdvancedComponent', () => {
  let run: ReturnType<typeof vi.fn<(q: AdvancedQuery) => Observable<AdvancedResponse>>>;
  const setup = (metrics: MetricInfo[] = METRICS, openAll = true) => {
    vi.useFakeTimers();
    stubLocalStorage();
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
    run = vi.fn<(q: AdvancedQuery) => Observable<AdvancedResponse>>(() => of(reply()));
    TestBed.configureTestingModule({
      imports: [AdvancedComponent],
      providers: [
        {
          provide: AdvancedApi,
          useValue: {
            metrics: () => of(metrics),
            details: () => of({ job: ['Orders.Api', 'Users.Api'] }),
            run,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(AdvancedComponent);
    if (openAll) (fixture.componentInstance as unknown as { group: { set(v: string): void } }).group.set('all');
    const el = fixture.nativeElement as HTMLElement;
    document.body.appendChild(el); // attached, so focus can be checked
    const settle = async () => {
      fixture.detectChanges();
      await vi.advanceTimersByTimeAsync(300);
      fixture.detectChanges();
    };
    const texts = (sel: string) => [...el.querySelectorAll(sel)].map((n) => n.textContent!.trim());
    const click = async (sel: string, text: string) => {
      [...el.querySelectorAll<HTMLElement>(sel)]
        .find((b) => b.textContent!.includes(text))!
        .click();
      await settle();
    };
    return { fixture, el, settle, texts, click };
  };
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  describe('groups', () => {
    it('opens on groups that have metrics, with All metrics last, and back returns to them', async () => {
      const { settle, texts, click } = setup(
        [...METRICS, { name: 'node_load1', kind: 'gauge', help: '' }],
        false,
      );
      await settle();
      expect(texts('.metric-list .name')).toEqual(['Host', 'API', 'All metrics']); // no Health metric here
      await click('.metric-list button', 'Host');
      expect(texts('.metric-list .name')).toEqual(['node_load1']);
      expect(document.activeElement?.textContent).toContain('All groups');
      await click('button', 'All groups');
      await click('.metric-list button', 'All metrics');
      expect(texts('.metric-list .name')).toHaveLength(4);
    });
  });

  it('lists every metric with plain words, never jargon', async () => {
    const { el, settle, texts } = setup();
    await settle();
    expect(texts('.metric-list button')).toHaveLength(3);
    expect(el.textContent).toContain('Keeps counting up');
    expect(el.textContent).toContain('Goes up and down');
    expect(el.textContent).toContain('Measures sizes or times');
    expect(el.textContent).not.toMatch(/\b(counter|gauge|histogram)\b/i);
    expect(run).not.toHaveBeenCalled();
  });

  it('search narrows the list', async () => {
    const { el, settle, texts } = setup();
    await settle();
    const box = el.querySelector<HTMLInputElement>('input[type=search]')!;
    box.value = 'memory';
    box.dispatchEvent(new Event('input'));
    await settle();
    expect(texts('.metric-list button')[0]).toContain('process_memory_usage_bytes');
    expect(texts('.metric-list button')).toHaveLength(1);
  });

  it.each([
    ['orders_created_total', ['Per second', 'Added in the last 5 min']],
    ['process_memory_usage_bytes', ['Right now', 'Average', 'Highest', 'Lowest']],
    ['request_seconds', ['Typical', 'Slowest 5%', 'Slowest 1%']],
  ])('picking %s offers only the ways that fit it', async (name, ways) => {
    const { settle, texts, click } = setup();
    await settle();
    await click('.metric-list button', name);
    expect(texts('[aria-label="Show it as"] button')).toEqual(ways);
  });

  it('picking a metric draws it once with the first way', async () => {
    const { settle, click, el } = setup();
    await settle();
    await click('.metric-list button', 'orders_created_total');
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith({
      metric: 'orders_created_total',
      how: 'perSecond',
      filters: [],
      look: 'line',
      rangeMinutes: 60,
    });
    expect(el.textContent).toContain('orders_created_total, per second');
  });

  it('splitting by a detail and narrowing down both re-run the chart', async () => {
    const { settle, click, el } = setup();
    await settle();
    await click('.metric-list button', 'orders_created_total');
    await chooseOption(settle, el, 'Split into lines', 'job');
    expect(run).toHaveBeenLastCalledWith(expect.objectContaining({ splitBy: 'job' }));

    await chooseOption(settle, el, 'Narrow down by', 'job');
    await chooseOption(settle, el, 'Value for job', 'Users.Api');
    await click('.add-filter', 'Add');
    expect(run).toHaveBeenLastCalledWith(
      expect.objectContaining({ filters: [{ detail: 'job', value: 'Users.Api' }] }),
    );
  });

  it('changing the time range re-runs', async () => {
    const { settle, click } = setup();
    await settle();
    await click('.metric-list button', 'orders_created_total');
    await click('[aria-label="Time range"] button', '6 hours');
    expect(run).toHaveBeenLastCalledWith(expect.objectContaining({ rangeMinutes: 360 }));
  });

  it('shows the error and tries again on request', async () => {
    const { settle, click, el } = setup();
    run.mockReturnValueOnce(throwError(() => new Error('boom')));
    await settle();
    await click('.metric-list button', 'orders_created_total');
    expect(el.textContent).toContain('boom');
    await click('.message button', 'Try again');
    expect(run).toHaveBeenCalledTimes(2);
    expect(el.textContent).not.toContain('boom');
  });

  it('says when it showed only the first 20 lines', async () => {
    const { settle, click, el } = setup();
    run.mockReturnValue(of(reply({ truncated: true })));
    await settle();
    await click('.metric-list button', 'orders_created_total');
    expect(el.textContent).toContain('Showing the first 20 lines.');
  });

  it('shows the empty state, not an error, when there is no data', async () => {
    const { settle, click, el } = setup();
    run.mockReturnValue(of(reply({ series: [] })));
    await settle();
    await click('.metric-list button', 'orders_created_total');
    expect(el.textContent).toContain('No data in this time range');
  });

  /** Opens the custom dropdown named `label` and clicks the option with that text. */
  async function chooseOption(
    settle: () => Promise<void>,
    el: HTMLElement,
    label: string,
    text: string,
  ) {
    el.querySelector<HTMLElement>(`button[aria-label="${label}"]`)!.click();
    await settle();
    [...el.querySelectorAll<HTMLElement>('[role=option]')]
      .find((o) => o.textContent!.trim() === text)!
      .click();
    await settle();
  }

  async function addFilter(settle: () => Promise<void>, el: HTMLElement, value: string) {
    await chooseOption(settle, el, 'Narrow down by', 'job');
    await chooseOption(settle, el, 'Value for job', value);
    el.querySelector<HTMLElement>('.add-filter')!.click();
    await settle();
  }

  it('a second value for the same detail replaces the first (two would never match)', async () => {
    const { settle, click, el } = setup();
    await settle();
    await click('.metric-list button', 'orders_created_total');
    await addFilter(settle, el, 'Orders.Api');
    await addFilter(settle, el, 'Users.Api');
    expect(run).toHaveBeenLastCalledWith(
      expect.objectContaining({ filters: [{ detail: 'job', value: 'Users.Api' }] }),
    );
    expect(el.textContent).toContain('only job Users.Api.');
    expect(el.textContent).not.toContain('only job Orders.Api');
  });

  it('removing a chip puts keyboard focus back on the narrow-down control', async () => {
    const { settle, click, el } = setup();
    await settle();
    await click('.metric-list button', 'orders_created_total');
    await addFilter(settle, el, 'Orders.Api');
    el.querySelector<HTMLElement>('[aria-label="Remove job Orders.Api"]')!.click();
    await settle();
    expect(document.activeElement).toBe(el.querySelector('button[aria-label="Narrow down by"]'));
  });

  it('keeps announcement regions in the page so screen readers hear changes', async () => {
    const { settle, click, el } = setup();
    await settle();
    expect(el.querySelector('.count[role=status]')!.textContent).toContain('3 metrics');
    const box = el.querySelector<HTMLInputElement>('input[type=search]')!;
    box.value = 'memory';
    box.dispatchEvent(new Event('input'));
    await settle();
    expect(el.querySelector('.count[role=status]')!.textContent).toContain('1 metric');
    expect(el.querySelector('.count[role=status]')!.textContent).not.toContain('1 metrics');

    await click('.metric-list button', 'process_memory_usage_bytes');
    const note = el.querySelector('.note-status[role=status]')!;
    expect(note.textContent!.trim()).toBe('');
    run.mockReturnValue(of(reply({ truncated: true })));
    await click('[aria-label="Time range"] button', '6 hours');
    expect(el.querySelector('.note-status[role=status]')).toBe(note); // same element, text changed
    expect(note.textContent).toContain('Showing the first 20 lines.');
  });

  it('the empty state talks about this metric, not about failure charts or traffic', async () => {
    const { settle, click, el } = setup();
    run.mockReturnValue(of(reply({ series: [] })));
    await settle();
    await click('.metric-list button', 'process_memory_usage_bytes');
    expect(el.textContent).toContain('No data in this time range');
    expect(el.textContent).not.toMatch(/good news|getting traffic/);
  });

  describe('saving to a dashboard', () => {
    it('offers Save to dashboard only once a metric is picked, and saves exactly what is drawn', async () => {
      const { settle, click, el } = setup();
      await settle();
      expect(el.querySelector('.save-open')).toBeNull();
      await click('.metric-list button', 'orders_created_total');
      const open = el.querySelector<HTMLButtonElement>('.save-open')!;
      expect(open.disabled).toBe(false);
      const drawn = run.mock.calls.at(-1)![0];

      open.click();
      await settle();
      const name = el.querySelector<HTMLInputElement>('input[name=title]')!;
      expect(name.value).toBe(describeAdvanced(drawn));
      const dash = el.querySelector<HTMLInputElement>('input[name=newName]')!;
      dash.value = 'Ops';
      dash.dispatchEvent(new Event('input'));
      await settle();
      el.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
      await settle();

      expect(TestBed.inject(DashboardStore).dashboards()[0].charts[0].query).toEqual(drawn);
      expect(el.querySelector('.saved[role=status]')!.textContent).toContain('Saved to Ops');
    });

    it('forgets the old "Saved to" message when another metric is picked', async () => {
      const { settle, click, el } = setup();
      await settle();
      await click('.metric-list button', 'orders_created_total');
      el.querySelector<HTMLButtonElement>('.save-open')!.click();
      await settle();
      const dash = el.querySelector<HTMLInputElement>('input[name=newName]')!;
      dash.value = 'Ops';
      dash.dispatchEvent(new Event('input'));
      await settle();
      el.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
      await settle();
      expect(el.querySelector('.saved')!.textContent).toContain('Saved to Ops');
      await click('.metric-list button', 'process_memory_usage_bytes');
      expect(el.querySelector('.saved')!.textContent!.trim()).toBe('');
    });

    it('forgets "Saved to" as soon as the chart changes, since the changed chart is not the saved one', async () => {
      const { settle, click, el } = setup();
      await settle();
      await click('.metric-list button', 'orders_created_total');
      el.querySelector<HTMLButtonElement>('.save-open')!.click();
      await settle();
      const dash = el.querySelector<HTMLInputElement>('input[name=newName]')!;
      dash.value = 'Ops';
      dash.dispatchEvent(new Event('input'));
      await settle();
      el.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
      await settle();
      expect(el.querySelector('.saved')!.textContent).toContain('Saved to Ops');

      await click('[aria-label="Show it as"] button', 'Added in the last 5 min');
      expect(el.querySelector('.saved')!.textContent!.trim()).toBe('');
    });
  });

  describe('About this metric', () => {
    it('shows our plain sentence below the chart', async () => {
      const { settle, click, el } = setup();
      await settle();
      await click('.metric-list button', 'orders_created_total');
      const about = el.querySelector('.about')!;
      expect(about.textContent).toContain('About this metric');
      expect(about.textContent).toContain(GLOSSARY['orders_created_total']);
      const chart = el.querySelector('.chart-card')!;
      expect(chart.compareDocumentPosition(about) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("falls back to Prometheus's description (trimmed) for a metric we have no sentence for", async () => {
      const { settle, click, el } = setup([
        { name: 'brand_new_metric', kind: 'gauge', help: '  Made up.  ' },
      ]);
      await settle();
      await click('.metric-list button', 'brand_new_metric');
      expect(el.querySelector('.about p')!.textContent!.trim()).toBe('Made up.');
    });

    it('shows no empty box when there is nothing to say', async () => {
      const { settle, click, el } = setup([{ name: 'brand_new_metric', kind: 'gauge', help: '' }]);
      await settle();
      await click('.metric-list button', 'brand_new_metric');
      expect(el.querySelector('.about')).toBeNull();
      expect(el.textContent).not.toContain('About this metric');
    });
  });
});
