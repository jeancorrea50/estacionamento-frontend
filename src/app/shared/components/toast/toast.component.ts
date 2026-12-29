import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ToastService, type ToastLevel, type ToastMessage } from '../../../core/api/services/toast.service';
import { PlacaComponent } from '../../ui/placa/placa.component';

const MAXIMO = 3;
/** Problema fica mais tempo: o operador pode estar olhando para a pista. */
const DURACAO_MS: Record<ToastLevel, number> = { success: 4_500, info: 4_500, warning: 8_000, error: 8_000 };
const ICONES: Record<ToastLevel, string> = {
  success: 'check_circle',
  error: 'error',
  warning: 'warning',
  info: 'info',
};

interface ToastAberto extends ToastMessage {
  id: number;
  level: ToastLevel;
}

@Component({
  selector: 'app-toast',
  standalone: true,
  imports: [PlacaComponent],
  templateUrl: './toast.component.html',
  styleUrls: ['./toast.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToastComponent {
  readonly abertos = signal<ToastAberto[]>([]);
  readonly icones = ICONES;
  private readonly timers = new Map<number, ReturnType<typeof setTimeout>>();
  private proximo = 1;

  constructor() {
    inject(ToastService)
      .messages$.pipe(takeUntilDestroyed())
      .subscribe((m) => this.abrir(m));
    inject(DestroyRef).onDestroy(() => this.timers.forEach((t) => clearTimeout(t)));
  }

  fechar(id: number): void {
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
    this.abertos.update((lista) => lista.filter((t) => t.id !== id));
  }

  private abrir(m: ToastMessage): void {
    const novo: ToastAberto = { ...m, id: this.proximo++, level: m.level ?? 'info' };
    // O mesmo aviso repetido renova o tempo em vez de encher a tela.
    const igual = this.abertos().find((t) => t.message === m.message && t.placa === m.placa && t.level === novo.level);
    if (igual) this.fechar(igual.id);
    while (this.abertos().length >= MAXIMO) this.fechar(this.abertos()[0].id);
    this.abertos.update((lista) => [...lista, novo]);
    this.timers.set(novo.id, setTimeout(() => this.fechar(novo.id), DURACAO_MS[novo.level]));
  }
}
