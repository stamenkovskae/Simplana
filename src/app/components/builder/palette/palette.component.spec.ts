import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { AdvancedApi } from '../../../query/advanced-api';
import { QueryState } from '../query-state';
import { PaletteComponent } from './palette.component';

const setup = () => {
  vi.useFakeTimers();
  TestBed.configureTestingModule({
    imports: [PaletteComponent],
    providers: [
      {
        provide: AdvancedApi,
        useValue: {
          metrics: () =>
            of(
              ['up', 'node_cpu_seconds_total', 'node_boot_time_seconds'].map((name) => ({
                name,
                kind: 'gauge',
                help: '',
              })),
            ),
          details: (m: string) => of(m === 'node_boot_time_seconds' ? { instance: ['web-1'] } : {}),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(PaletteComponent);
  const el = fixture.nativeElement as HTMLElement;
  document.body.appendChild(el);
  const settle = async () => {
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(10);
    fixture.detectChanges();
  };
  const texts = (sel: string) => [...el.querySelectorAll(sel)].map((n) => n.textContent!.trim());
  const click = async (text: string) => {
    [...el.querySelectorAll<HTMLElement>('button')].find((b) => b.textContent!.includes(text))!.click();
    await settle();
  };
  return { el, settle, texts, click, state: TestBed.inject(QueryState) };
};

describe('PaletteComponent', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('opens on groups, hides groups with nothing to show, and keeps the catch-all last', async () => {
    const { settle, texts } = setup();
    await settle();
    expect(texts('.card strong')).toEqual(['Health', 'Host', 'All simple stuff']); 
  });

  it('a group shows only its one-click charts; picking one draws it for the machine; back returns', async () => {
    const { el, settle, texts, click, state } = setup();
    await settle();
    await click('Health');
    expect(texts('.pick')).toEqual(['Is it up?', 'CPU used']);
    expect(el.querySelector('.blk:not(.pick)')).toBeNull(); 
    expect(document.activeElement?.textContent).toContain('All groups');
    await click('CPU used');
    expect(state.recipe()).toMatchObject({ recipe: 'cpu-used', instance: 'web-1' });
    await click('All groups');
    expect(texts('.card strong')).toContain('Host');
  });
});
