import { stubLocalStorage } from '../../../dashboards/fake-storage';
import { Component, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DashboardStore } from '../../../dashboards/dashboard-store';
import { AdvancedQuery } from '../../../query/advanced-query';
import { ChartQuery } from '../../../query/chart-query';
import { describeAdvanced } from '../../../query/describe-advanced';
import { SaveDialogComponent } from './save-dialog.component';

const q: ChartQuery = {
  metric: 'requests',
  speed: 'minute',
  filters: [],
  look: 'line',
  rangeMinutes: 30,
};

@Component({
  imports: [SaveDialogComponent],
  template: `<app-save-dialog [query]="q" (saved)="msg = $event" />`,
})
class Host {
  q: ChartQuery | AdvancedQuery = q;
  msg = '';
  dlg = viewChild.required(SaveDialogComponent);
}

describe('SaveDialogComponent', () => {
  beforeEach(() => {
    stubLocalStorage();
    // jsdom has no <dialog> methods
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
  });

  const setup = (query?: ChartQuery | AdvancedQuery) => {
    const f = TestBed.createComponent(Host);
    if (query) f.componentInstance.q = query;
    f.detectChanges();
    f.componentInstance.dlg().open();
    f.detectChanges();
    return { f, el: f.nativeElement as HTMLElement, store: TestBed.inject(DashboardStore) };
  };
  const type = (input: HTMLInputElement, v: string) => {
    input.value = v;
    input.dispatchEvent(new Event('input'));
  };

  it('defaults the name to describe(query) and needs a dashboard name before saving', () => {
    const { f, el } = setup();
    const name = el.querySelector('input[name=title]') as HTMLInputElement;
    expect(name.value).toBe('Requests, per minute');
    const btn = el.querySelector('button[type=submit]') as HTMLButtonElement;
    f.detectChanges();
    expect(btn.disabled).toBe(true);
    type(el.querySelector('input[name=newName]')!, 'Ops');
    f.detectChanges();
    expect(btn.disabled).toBe(false);
  });

  it('saves into a new dashboard and announces it', () => {
    const { f, el, store } = setup();
    type(el.querySelector('input[name=newName]')!, 'Ops');
    f.detectChanges();
    (el.querySelector('button[type=submit]') as HTMLButtonElement).click();
    expect(store.dashboards()[0]).toMatchObject({
      name: 'Ops',
      charts: [{ title: 'Requests, per minute' }],
    });
    expect(f.componentInstance.msg).toBe('Ops');
  });

  it('preselects an existing dashboard', () => {
    TestBed.inject(DashboardStore).save('x', q, { name: 'Existing' });
    const { f, el, store } = setup();
    expect(el.querySelector('input[name=newName]')).toBeNull();
    (el.querySelector('button[type=submit]') as HTMLButtonElement).click();
    expect(store.dashboards()).toHaveLength(1);
    expect(store.dashboards()[0].charts).toHaveLength(2);
    expect(f.componentInstance.msg).toBe('Existing');
  });

  describe('with an Advanced chart', () => {
    const adv: AdvancedQuery = {
      metric: 'aspnetcore_routing_match_attempts_total',
      how: 'perSecond',
      filters: [],
      splitBy: 'job',
      look: 'line',
      rangeMinutes: 60,
    };

    it('names the chart in plain words and saves the Advanced query itself', () => {
      const { f, el, store } = setup(adv);
      expect((el.querySelector('input[name=title]') as HTMLInputElement).value).toBe(
        describeAdvanced(adv),
      );
      type(el.querySelector('input[name=newName]')!, 'Ops');
      f.detectChanges();
      (el.querySelector('button[type=submit]') as HTMLButtonElement).click();
      expect(store.dashboards()[0].charts[0].query).toEqual(adv);
      expect(f.componentInstance.msg).toBe('Ops');
    });
  });

  describe('the Dashboard chooser', () => {
    it('is the custom dropdown, not a native select', () => {
      TestBed.inject(DashboardStore).save('x', q, { name: 'Existing' });
      const { el } = setup();
      expect(el.querySelector('select')).toBeNull();
      const box = el.querySelector('button[role=combobox][aria-label="Dashboard"]');
      expect(box?.textContent).toContain('Existing');
    });

    it('choosing "New dashboard…" asks for its name', () => {
      TestBed.inject(DashboardStore).save('x', q, { name: 'Existing' });
      const { f, el } = setup();
      expect(el.querySelector('input[name=newName]')).toBeNull();
      (el.querySelector('button[role=combobox]') as HTMLButtonElement).click();
      f.detectChanges();
      [...el.querySelectorAll<HTMLElement>('[role=option]')]
        .find((o) => o.textContent!.includes('New dashboard'))!
        .click();
      f.detectChanges();
      expect(el.querySelector('input[name=newName]')).not.toBeNull();
    });
  });
});
