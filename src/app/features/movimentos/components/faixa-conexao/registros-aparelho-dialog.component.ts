import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef, type MatDialogConfig } from '@angular/material/dialog';
import { PlacaComponent } from '../../../../shared/ui/placa/placa.component';
import { FilaLeituras, type RegistroAparelho } from '../../../leitura-placas/fila-leituras';
import { horaLeitura } from '../leituras-dialog/leitura-texto.util';

export interface RegistrosAparelhoData {
  timeZoneId: string | null;
}

export function registrosAparelhoConfig(data: RegistrosAparelhoData): MatDialogConfig<RegistrosAparelhoData> {
  return {
    data,
    panelClass: 'gts-dialog-main',
    ariaLabelledBy: 'registrosTitulo',
    // É consulta, não formulário: Esc e clique fora fecham.
    disableClose: false,
    width: 'min(640px, calc(100vw - 32px))',
    maxWidth: '100vw',
    maxHeight: 'calc(100dvh - 32px)',
    autoFocus: 'dialog',
    restoreFocus: true,
  };
}

interface Grupo {
  titulo: string;
  selo: string;
  tom: string;
  itens: { r: RegistroAparelho; texto: string; hora: string }[];
}

/** O que está guardado neste aparelho e o que o servidor já recebeu desde que a página abriu. */
@Component({
  selector: 'app-registros-aparelho-dialog',
  standalone: true,
  imports: [PlacaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './registros-aparelho-dialog.component.scss',
  template: `
    <div class="ra">
      <header>
        <h2 id="registrosTitulo">Registros deste aparelho</h2>
        <button type="button" class="ra__fechar" aria-label="Fechar" (click)="ref.close()">
          <span class="material-symbols-outlined" aria-hidden="true">close</span>
        </button>
      </header>
      <div class="ra__corpo">
        @for (g of grupos(); track g.titulo) {
          <h3>{{ g.titulo }} ({{ g.itens.length }})</h3>
          <ul>
            @for (x of g.itens; track x.r.eventoId) {
              <li>
                <app-placa [valor]="x.r.placa" />
                <span class="ra__texto">
                  <strong>{{ x.texto }}</strong>
                  <span>{{ x.r.camera }} · {{ x.hora }}</span>
                </span>
                @if (x.r.etapa === 'recusada') {
                  <button
                    type="button"
                    class="btn btn--secondary"
                    [attr.aria-label]="'Descartar a placa ' + x.r.placa"
                    (click)="fila.descartar(x.r.eventoId)"
                  >
                    Descartar
                  </button>
                } @else {
                  <span class="cfg-selo" [class]="'cfg-selo--' + g.tom">{{ g.selo }}</span>
                }
              </li>
            }
          </ul>
        } @empty {
          <p>Nenhum registro guardado. O servidor já recebeu tudo.</p>
        }
      </div>
      <footer>
        <button type="button" class="btn btn--secondary" (click)="ref.close()">Fechar</button>
        <button type="button" class="btn btn--primary" [disabled]="!fila.registros().length" (click)="fila.tentarAgora(true)">
          Enviar agora
        </button>
      </footer>
    </div>
  `,
})
export class RegistrosAparelhoDialogComponent {
  readonly ref = inject<MatDialogRef<RegistrosAparelhoDialogComponent>>(MatDialogRef);
  readonly fila = inject(FilaLeituras);
  private readonly data = inject<RegistrosAparelhoData>(MAT_DIALOG_DATA);

  readonly grupos = computed<Grupo[]>(() => {
    const registros = this.fila.registros();
    const itens = (lista: RegistroAparelho[], texto: (r: RegistroAparelho) => string) =>
      lista.map((r) => ({ r, texto: texto(r), hora: horaLeitura(new Date(r.instante).toISOString(), this.data.timeZoneId) }));
    return [
      {
        titulo: 'Precisa conferir', selo: '', tom: 'erro',
        itens: itens(registros.filter((r) => r.etapa === 'recusada'), (r) => r.motivo || 'O servidor não aceitou este registro.'),
      },
      {
        titulo: 'Aguardando envio', selo: 'Aguardando envio', tom: 'alerta',
        itens: itens(registros.filter((r) => r.etapa === 'enviar'), () => 'Placa lida, ainda não chegou ao servidor'),
      },
      {
        titulo: 'Enviando a foto', selo: 'Placa recebida', tom: 'info',
        itens: itens(registros.filter((r) => r.etapa === 'foto'), () => 'A placa já foi registrada; falta só a imagem'),
      },
      {
        titulo: 'Recebidos pelo servidor', selo: 'Confirmado', tom: 'ok',
        itens: itens(
          this.fila.recebidos().filter((r) => !registros.some((x) => x.eventoId === r.eventoId)),
          () => 'Recebido e apagado deste aparelho'
        ),
      },
    ].filter((g) => g.itens.length);
  });
}
