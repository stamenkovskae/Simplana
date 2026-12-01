import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { AnyQuery, DashboardStore } from '../../../dashboards/dashboard-store';
import { isAdvanced } from '../../../query/advanced-query';
import { isRecipe, recipeTitle } from '../../../query/recipes';
import { describe } from '../../../query/describe';
import { describeAdvanced } from '../../../query/describe-advanced';
import { SelectComponent, SelectOption } from '../../select/select.component';

const NEW = '__new__';

@Component({
  selector: 'app-save-dialog',
  imports: [SelectComponent],
  templateUrl: './save-dialog.component.html',
  styleUrl: './save-dialog.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SaveDialogComponent {
  readonly query = input.required<AnyQuery>();
  readonly saved = output<string>(); // dashboard name

  protected readonly store = inject(DashboardStore);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');

  protected readonly title = signal('');
  protected readonly target = signal(NEW);
  protected readonly newName = signal('');
  protected readonly NEW = NEW;
  protected readonly dashboardOptions = computed<SelectOption[]>(() => [
    ...this.store.dashboards().map((d) => ({ value: d.id, label: d.name })),
    { value: NEW, label: 'New dashboard…' },
  ]);
  protected readonly canSave = computed(
    () => !!this.title().trim() && (this.target() !== NEW || !!this.newName().trim()),
  );

  open(): void {
    const q = this.query();
    this.title.set(isRecipe(q) ? recipeTitle(q) : isAdvanced(q) ? describeAdvanced(q) : describe(q));
    const ds = this.store.dashboards();
    this.target.set(ds.length ? ds[0].id : NEW);
    this.newName.set('');
    this.dialog().nativeElement.showModal();
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  protected save(): void {
    if (!this.canSave()) return;
    const t = this.target();
    const name = this.store.save(
      this.title().trim(),
      this.query(),
      t === NEW ? { name: this.newName().trim() } : { id: t },
    );
    this.close();
    this.saved.emit(name);
  }

  protected val(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }
}
