import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { PlacaComponent } from '../../../../shared/ui/placa/placa.component';
import type { LeituraPlaca } from '../../../configuracoes/models/vision.models';
import type { RegistroAparelho } from '../../../leitura-placas/fila-leituras';
import { horaLeitura } from '../leituras-dialog/leitura-texto.util';
import { situacaoPendente, type PendenteCamera } from '../placa-lida-dialog/placa-lida.util';
import { textoPassagem } from './passagem.util';

/** Veículos lidos que esperam o operador. */
@Component({
  selector: 'app-fila-decisoes',
  standalone: true,
  imports: [PlacaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './portaria-leituras.component.scss',
  template: `
    @if (pendentes().length) {
      <section class="lst lst--fila" aria-labelledby="filaTitulo">
        <header>
          <h2 id="filaTitulo" role="status">Aguardando sua decisão ({{ pendentes().length }})</h2>
        </header>
        <ul>
          @for (p of pendentes(); track p.leituraId) {
            <li>
              <app-placa [valor]="p.placaLida" />
              <span class="lst__texto">
                <strong>{{ situacao(p) }}</strong>
                <span>{{ p.camera }} · {{ hora(p.dataHoraUtc) }}</span>
              </span>
              @if (podeDecidir()) {
                <button
                  type="button"
                  class="btn btn--primary"
                  [attr.aria-label]="'Decidir a placa ' + p.placaLida"
                  (click)="decidir.emit(p)"
                >
                  Decidir
                </button>
              }
            </li>
          }
        </ul>
      </section>
    }
  `,
})
export class FilaDecisoesComponent {
  readonly pendentes = input.required<PendenteCamera[]>();
  readonly podeDecidir = input(true);
  readonly timeZoneId = input<string | null>(null);
  readonly decidir = output<PendenteCamera>();
  readonly situacao = situacaoPendente;

  hora(utc: string): string {
    return horaLeitura(utc, this.timeZoneId(), false);
  }
}

/** As demais aparecem em "Ver pendentes". */
const GUARDADAS = 5;

/** Últimos veículos que passaram pelas câmeras e o que aconteceu com cada um. */
@Component({
  selector: 'app-ultimas-passagens',
  standalone: true,
  imports: [PlacaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './portaria-leituras.component.scss',
  template: `
    <section class="lst" aria-labelledby="passagensTitulo">
      <header>
        <h2 id="passagensTitulo">Últimas passagens</h2>
        <button type="button" class="btn btn--secondary lst__fotos" (click)="verTodas.emit()">
          <span class="material-symbols-outlined" aria-hidden="true">photo_library</span>Histórico de fotos
        </button>
      </header>
      <ul>
        @for (g of naoEnviadas(); track g.eventoId) {
          <li>
            <app-placa [valor]="g.placa" />
            <span class="lst__texto">
              <strong>Placa lida, ainda não chegou ao servidor</strong>
              <span>{{ g.camera }} · {{ g.hora }}</span>
            </span>
            <span class="cfg-selo cfg-selo--alerta">Aguardando envio</span>
          </li>
        }
        @for (x of linhas(); track x.l.id) {
          <li>
            <app-placa [valor]="x.l.placa" />
            <span class="lst__texto">
              <strong>{{ x.t.titulo }}</strong>
              <span>{{ x.l.cameraDescricao }} · {{ x.hora }}</span>
            </span>
            <span class="cfg-selo" [class]="'cfg-selo--' + x.t.tom">{{ x.t.selo }}</span>
          </li>
        }
        @if (!linhas().length && !naoEnviadas().length) {
          <li class="lst__vazia">Nenhum veículo passou pelas câmeras ainda.</li>
        }
      </ul>
    </section>
  `,
})
export class UltimasPassagensComponent {
  readonly passagens = input.required<LeituraPlaca[]>();
  readonly timeZoneId = input<string | null>(null);
  /** Registros deste aparelho; mostra os que o servidor ainda não recebeu. */
  readonly guardadas = input<RegistroAparelho[]>([]);
  readonly verTodas = output<void>();
  readonly naoEnviadas = computed(() =>
    this.guardadas()
      .filter((r) => r.etapa === 'enviar')
      .slice(-GUARDADAS)
      .reverse()
      .map((r) => ({ ...r, hora: horaLeitura(new Date(r.instante).toISOString(), this.timeZoneId(), false) }))
  );
  readonly linhas = computed(() =>
    this.passagens().map((l) => ({ l, t: textoPassagem(l), hora: horaLeitura(l.dataHoraUtc, this.timeZoneId(), false) }))
  );
}
