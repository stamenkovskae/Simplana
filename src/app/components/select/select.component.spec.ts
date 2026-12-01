import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SelectComponent, SelectOption } from './select.component';

@Component({
  imports: [SelectComponent],
  template: `<app-select
    #dd
    label="Fruit"
    placeholder="Pick one"
    [options]="options"
    [(value)]="value"
  />`,
})
class Host {
  options: SelectOption[] = [
    { value: 'a', label: 'Apple' },
    { value: 'b', label: 'Banana' },
    { value: 'c', label: 'Cherry' },
  ];
  value = signal('');
}

describe('SelectComponent', () => {
  const setup = () => {
    const fixture = TestBed.createComponent(Host);
    const el = fixture.nativeElement as HTMLElement;
    document.body.appendChild(el); 
    fixture.detectChanges();
    const trigger = () => el.querySelector<HTMLButtonElement>('button[role=combobox]')!;
    const options = () => [...el.querySelectorAll<HTMLElement>('[role=option]')];
    const key = (k: string) => {
      trigger().dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
      fixture.detectChanges();
    };
    return { fixture, el, host: fixture.componentInstance, trigger, options, key };
  };
  afterEach(() => (document.body.innerHTML = ''));

  it('is a closed combobox named by its label, showing the placeholder', () => {
    const { el, trigger } = setup();
    expect(trigger().getAttribute('aria-label')).toBe('Fruit');
    expect(trigger().getAttribute('aria-haspopup')).toBe('listbox');
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    expect(trigger().textContent).toContain('Pick one');
    expect(el.querySelector('[role=listbox]')).toBeNull();
  });

  it('shows the label of the chosen option', () => {
    const { fixture, host, trigger } = setup();
    host.value.set('b');
    fixture.detectChanges();
    expect(trigger().textContent).toContain('Banana');
    expect(trigger().textContent).not.toContain('Pick one');
  });

  it('opens on click, listing every option and marking the chosen one', () => {
    const { fixture, host, trigger, options, el } = setup();
    host.value.set('b');
    fixture.detectChanges();
    trigger().click();
    fixture.detectChanges();
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelector('[role=listbox]')).not.toBeNull();
    expect(options().map((o) => o.textContent!.trim())).toEqual(['Apple', 'Banana', 'Cherry']);
    expect(options().map((o) => o.getAttribute('aria-selected'))).toEqual([
      'false',
      'true',
      'false',
    ]);
  });

  it('clicking an option picks it and closes the list', () => {
    const { fixture, host, trigger, options, el } = setup();
    trigger().click();
    fixture.detectChanges();
    options()[2].click();
    fixture.detectChanges();
    expect(host.value()).toBe('c');
    expect(el.querySelector('[role=listbox]')).toBeNull();
    expect(trigger().textContent).toContain('Cherry');
  });

  it('works from the keyboard: arrows move, Enter picks', () => {
    const { fixture, host, trigger, options, key, el } = setup();
    key('ArrowDown'); // opens
    expect(el.querySelector('[role=listbox]')).not.toBeNull();
    key('ArrowDown');
    key('ArrowDown');
    key('ArrowUp');
    const active = trigger().getAttribute('aria-activedescendant');
    expect(options().find((o) => o.id === active)!.textContent).toContain('Banana');
    key('Enter');
    expect(host.value()).toBe('b');
    expect(el.querySelector('[role=listbox]')).toBeNull();
    fixture.detectChanges();
  });

  it('Home and End jump to the first and last option', () => {
    const { trigger, options, key } = setup();
    key('ArrowDown');
    key('End');
    expect(
      options().find((o) => o.id === trigger().getAttribute('aria-activedescendant'))!.textContent,
    ).toContain('Cherry');
    key('Home');
    expect(
      options().find((o) => o.id === trigger().getAttribute('aria-activedescendant'))!.textContent,
    ).toContain('Apple');
  });

  it('Escape closes without changing the value and keeps focus on the control', () => {
    const { host, trigger, key, el } = setup();
    host.value.set('a');
    trigger().click();
    key('ArrowDown');
    key('Escape');
    expect(el.querySelector('[role=listbox]')).toBeNull();
    expect(host.value()).toBe('a');
    expect(document.activeElement).toBe(trigger());
  });

  it('clicking elsewhere closes it', () => {
    const { fixture, trigger, el } = setup();
    trigger().click();
    fixture.detectChanges();
    document.body.click();
    fixture.detectChanges();
    expect(el.querySelector('[role=listbox]')).toBeNull();
  });

  it('can be focused from outside (focus())', () => {
    const { fixture, trigger } = setup();
    const dd = fixture.debugElement.children[0].componentInstance as SelectComponent;
    dd.focus();
    expect(document.activeElement).toBe(trigger());
  });
});
