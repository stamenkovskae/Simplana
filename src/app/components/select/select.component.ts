import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  viewChild,
} from '@angular/core';

export interface SelectOption {
  value: string;
  label: string;
}

let nextId = 0;

@Component({
  selector: 'app-select',
  templateUrl: './select.component.html',
  styleUrl: './select.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:click)': 'onDocumentClick($event)' },
})
export class SelectComponent {
  readonly label = input.required<string>();
  readonly options = input.required<SelectOption[]>();
  readonly placeholder = input('');
  readonly value = model('');

  protected readonly id = `app-select-${nextId++}`;
  protected readonly open = signal(false);
  protected readonly active = signal(0);
  protected readonly selected = computed(() =>
    this.options().find((o) => o.value === this.value()),
  );

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const option = this.host.nativeElement.querySelector(`#${this.id}-opt-${this.active()}`);
      queueMicrotask(() => (option as HTMLElement | null)?.scrollIntoView?.({ block: 'nearest' }));
    });
  }

  focus() {
    this.trigger().nativeElement.focus();
  }

  protected toggle() {
    if (this.open()) this.open.set(false);
    else this.show();
  }

  private show() {
    this.active.set(
      Math.max(
        0,
        this.options().findIndex((o) => o.value === this.value()),
      ),
    );
    this.open.set(true);
  }

  protected choose(option: SelectOption) {
    this.value.set(option.value);
    this.open.set(false);
    this.focus();
  }

  protected onKey(e: KeyboardEvent) {
    const last = this.options().length - 1;
    const move = (to: number) => {
      if (this.open()) this.active.set(Math.max(0, Math.min(to, last)));
      else this.show();
    };
    switch (e.key) {
      case 'ArrowDown':
        move(this.active() + 1);
        break;
      case 'ArrowUp':
        move(this.active() - 1);
        break;
      case 'Home':
        move(0);
        break;
      case 'End':
        move(last);
        break;
      case 'Enter':
      case ' ':
        if (this.open()) this.choose(this.options()[this.active()]);
        else this.show();
        break;
      case 'Escape':
        if (!this.open()) return;
        this.open.set(false);
        this.focus();
        break;
      case 'Tab':
        this.open.set(false);
        return; // let focus move on
      default:
        return;
    }
    e.preventDefault();
  }

  protected onKeyUp(e: KeyboardEvent) {
    if (e.key === ' ') e.preventDefault();
  }

  protected onDocumentClick(e: Event) {
    if (!this.host.nativeElement.contains(e.target as Node)) this.open.set(false);
  }
}
