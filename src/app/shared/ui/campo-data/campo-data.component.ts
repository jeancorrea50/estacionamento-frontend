import { ChangeDetectionStrategy, Component, DestroyRef, forwardRef, inject, input } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ControlValueAccessor, FormControl, NG_VALUE_ACCESSOR, ReactiveFormsModule } from '@angular/forms';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { merge } from 'rxjs';

/** `1530`, `930` ou `9:30` → `HH:mm`. Incompleta ou inválida → null. */
export function normalizarHora(texto: string): string | null {
  const m = /^(\d{1,2}):?(\d{2})$/.exec(texto.trim());
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

/**
 * Substitui `<input type="date">` e, com `comHora`, `<input type="datetime-local">`: mesmos valores
 * (`yyyy-MM-dd` / `yyyy-MM-ddTHH:mm`, vazio = ''), sempre em dd/mm/aaaa e 24 horas.
 * A classe do campo (borda, altura) vai no próprio elemento.
 */
@Component({
  selector: 'app-campo-data',
  standalone: true,
  imports: [ReactiveFormsModule, MatDatepickerModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => CampoDataComponent), multi: true },
  ],
  template: `
    <input
      type="text"
      inputmode="numeric"
      autocomplete="off"
      placeholder="dd/mm/aaaa"
      maxlength="10"
      [id]="inputId()"
      [attr.aria-label]="rotulo() || null"
      [attr.aria-describedby]="descritoPor() || null"
      [attr.aria-invalid]="invalido() || null"
      [matDatepicker]="calendario"
      [min]="min() || null"
      [formControl]="data"
      #texto
      (blur)="sair(texto)"
    />
    @if (comHora()) {
      <input
        type="text"
        class="campo-data__hora"
        inputmode="numeric"
        autocomplete="off"
        placeholder="hh:mm"
        maxlength="5"
        aria-label="Hora"
        [formControl]="hora"
        (blur)="sair(texto)"
      />
    }
    <button
      type="button"
      class="campo-data__abrir"
      aria-label="Abrir calendário"
      [disabled]="data.disabled"
      (click)="calendario.open()"
    >
      <span class="material-symbols-outlined" aria-hidden="true">calendar_month</span>
    </button>
    <mat-datepicker #calendario />
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: 6px;
      box-sizing: border-box;
      min-width: 0;
    }

    :host(:focus-within) {
      outline: 2px solid color-mix(in srgb, var(--primary, #3d8bff) 45%, transparent);
      outline-offset: 0;
    }

    input {
      flex: 1 1 84px;
      min-width: 0;
      width: 84px;
      padding: 0;
      border: 0;
      outline: 0;
      background: transparent;
      color: inherit;
      font: inherit;
      font-variant-numeric: tabular-nums;
    }

    .campo-data__hora {
      flex: 0 0 46px;
      width: 46px;
    }

    .campo-data__abrir {
      display: inline-flex;
      flex: 0 0 auto;
      padding: 2px;
      border: 0;
      background: transparent;
      color: var(--muted, inherit);
      cursor: pointer;
    }

    .campo-data__abrir:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .campo-data__abrir .material-symbols-outlined {
      font-size: 18px;
    }

    /* Dois campos lado a lado no celular: dd/mm/aaaa inteiro a 16px (menos que isso o iOS dá zoom). */
    @media (max-width: 768px) {
      :host {
        gap: 0;
        padding-right: 2px !important;
      }

      .campo-data__abrir {
        min-width: 28px;
        justify-content: center;
        align-items: center;
      }
    }
  `,
})
export class CampoDataComponent implements ControlValueAccessor {
  readonly comHora = input(false);
  /** Id do campo de texto, para o `for` do rótulo. */
  readonly inputId = input('');
  readonly rotulo = input('');
  readonly descritoPor = input('');
  readonly invalido = input(false);
  readonly min = input<string | null>(null);
  /** Não aceita vazio: enquanto a data está incompleta nada muda e, ao sair, volta a última válida. */
  readonly obrigatorio = input(false);

  readonly data = new FormControl<string | null>(null);
  readonly hora = new FormControl('', { nonNullable: true });

  private aoMudar: (valor: string) => void = () => undefined;
  private aoSair: () => void = () => undefined;
  private emitido = '';

  constructor() {
    merge(this.data.valueChanges, this.hora.valueChanges)
      .pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe(() => this.emitir());
  }

  writeValue(valor: string | null): void {
    this.emitido = valor ?? '';
    this.data.setValue(this.emitido.slice(0, 10) || null, { emitEvent: false });
    this.hora.setValue(this.emitido.slice(11, 16), { emitEvent: false });
  }

  registerOnChange(fn: (valor: string) => void): void {
    this.aoMudar = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.aoSair = fn;
  }

  setDisabledState(desabilitado: boolean): void {
    const op = desabilitado ? 'disable' : 'enable';
    this.data[op]({ emitEvent: false });
    this.hora[op]({ emitEvent: false });
  }

  /** Texto inválido sai da tela: o que aparece é sempre o que será gravado. */
  sair(texto: HTMLInputElement): void {
    // Com o valor já nulo, o datepicker não reescreve o texto sozinho.
    if (!this.data.value) texto.value = '';
    this.hora.setValue(normalizarHora(this.hora.value) ?? '');
    if (this.obrigatorio() && !this.valor()) this.writeValue(this.emitido);
    this.aoSair();
  }

  private valor(): string {
    const data = this.data.value ?? '';
    if (!this.comHora()) return data;
    const hora = normalizarHora(this.hora.value);
    return data && hora ? `${data}T${hora}` : '';
  }

  private emitir(): void {
    const valor = this.valor();
    if (valor === this.emitido || (!valor && this.obrigatorio())) return;
    this.emitido = valor;
    this.aoMudar(valor);
  }
}
