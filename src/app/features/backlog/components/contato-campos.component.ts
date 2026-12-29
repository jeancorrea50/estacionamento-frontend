import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { TelefoneFormatDirective } from '../../cadastro/directives/telefone-format.directive';
import type { ChamadoContato } from '../models/chamado.models';
import { ReportarService } from '../services/reportar.service';
import { contatoTexto } from '../utils/contato.util';

/** Contato do chamado: mostra o do cadastro e pede só o que falta. */
@Component({
  selector: 'app-contato-campos',
  standalone: true,
  imports: [FormsModule, TelefoneFormatDirective],
  template: `
    <fieldset aria-describedby="contatoDica">
      <legend>Contato</legend>
      @if (registrado()) {
        <p class="cc__registrado">{{ registrado() }}</p>
      }
      @if (r(); as d) {
        @if (contato() !== undefined && !(contato()?.celular && contato()?.email)) {
          <div class="cc__linha">
            @if (!contato()?.celular) {
              <label>
                <span>Celular{{ contato()?.email ? ' (opcional)' : '' }}</span>
                <input
                  appTelefoneFormat
                  type="tel"
                  inputmode="tel"
                  autocomplete="tel-national"
                  placeholder="(00) 00000-0000"
                  [ngModel]="d.contatoCelular"
                  (ngModelChange)="reportar.alterar({ contatoCelular: $event })"
                />
              </label>
            }
            @if (!contato()?.email) {
              <label>
                <span>E-mail{{ contato()?.celular ? ' (opcional)' : '' }}</span>
                <input
                  type="text"
                  inputmode="email"
                  autocomplete="email"
                  maxlength="256"
                  [ngModel]="d.contatoEmail"
                  (ngModelChange)="reportar.alterar({ contatoEmail: $event })"
                />
              </label>
            }
          </div>
        }
      }
      <small id="contatoDica">
        @if (registrado()) {
          Contato do seu cadastro, para o suporte falar com você.
        } @else if (contato() === undefined) {
          Buscando o contato do seu cadastro...
        } @else if (contato()) {
          Informe pelo menos um dos dois.
        } @else {
          Se o seu cadastro já tem contato, pode deixar em branco.
        }
      </small>
    </fieldset>
  `,
  styleUrl: './contato-campos.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContatoCamposComponent {
  readonly reportar = inject(ReportarService);
  readonly r = this.reportar.rascunho;
  /** Contato do cadastro; undefined durante a consulta, null se ela falhar. */
  readonly contato = input.required<ChamadoContato | null | undefined>();
  readonly registrado = computed(() =>
    contatoTexto(this.contato()?.email ?? null, this.contato()?.celular ?? null),
  );
}
