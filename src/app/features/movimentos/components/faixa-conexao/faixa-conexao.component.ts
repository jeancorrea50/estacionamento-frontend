import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ConexaoService } from '../../../leitura-placas/conexao.service';
import { FilaLeituras } from '../../../leitura-placas/fila-leituras';
import { RegistrosAparelhoDialogComponent, registrosAparelhoConfig } from './registros-aparelho-dialog.component';

interface Faixa {
  tom: 'lenta' | 'sem' | 'voltou' | 'aviso';
  icone: string;
  titulo: string;
  texto: string;
}

const registros = (n: number) => (n === 1 ? '1 registro' : `${n} registros`);
const guardados = (n: number) => `${registros(n)} ${n === 1 ? 'guardado' : 'guardados'} neste aparelho`;

/** Situação da internet e do espaço do aparelho. Some quando está tudo certo. */
@Component({
  selector: 'app-faixa-conexao',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './faixa-conexao.component.scss',
  template: `
    @for (f of faixas(); track f.titulo) {
      <div class="fx" [class]="'fx--' + f.tom" role="status">
        <span class="material-symbols-outlined" aria-hidden="true">{{ f.icone }}</span>
        <p><strong>{{ f.titulo }}</strong> {{ f.texto }}</p>
        @if ($last && total()) {
          <button type="button" (click)="verPendentes()">Ver pendentes ({{ total() }})</button>
        }
      </div>
    }
  `,
})
export class FaixaConexaoComponent {
  private readonly conexao = inject(ConexaoService);
  private readonly fila = inject(FilaLeituras);
  private readonly dialog = inject(MatDialog);
  readonly timeZoneId = input<string | null>(null);

  readonly total = computed(() => this.fila.pendentes() + this.fila.recusados());

  readonly faixas = computed<Faixa[]>(() => {
    const lista = [this.espaco(), this.internet()].filter((f): f is Faixa => f !== null);
    const n = this.fila.recusados();
    if (!lista.length && n)
      lista.push({
        tom: 'aviso', icone: 'rule', titulo: 'Confira os registros',
        texto: `O servidor não aceitou ${registros(n)} deste aparelho.`,
      });
    return lista;
  });

  private readonly internet = computed<Faixa | null>(() => {
    const n = this.fila.pendentes();
    switch (this.conexao.estado()) {
      case 'sem':
        return {
          tom: 'sem', icone: 'cloud_off', titulo: 'Sem conexão',
          texto: n
            ? `${guardados(n)}. O envio é automático quando a internet voltar.`
            : 'As placas lidas serão guardadas neste aparelho até a internet voltar.',
        };
      case 'lenta':
        return {
          tom: 'lenta', icone: 'network_check', titulo: 'Internet lenta',
          texto: n
            ? `${guardados(n)}, enviando em segundo plano. Pode continuar trabalhando.`
            : 'O servidor está demorando para responder. Pode continuar trabalhando.',
        };
      case 'voltou':
        return {
          tom: 'voltou', icone: 'cloud_done', titulo: 'Conexão restabelecida',
          texto: n
            ? `Enviando os registros guardados: ${n === 1 ? 'falta 1' : `faltam ${n}`}.`
            : this.fila.recusados()
              ? `O servidor não aceitou ${registros(this.fila.recusados())} deste aparelho.`
              : 'Todos os registros foram enviados.',
        };
      default:
        return null;
    }
  });

  private readonly espaco = computed<Faixa | null>(() => {
    if (this.fila.espaco() === 'ok') return null;
    return this.fila.espaco() === 'pouco'
      ? {
          tom: 'aviso', icone: 'sd_card_alert', titulo: 'Pouco espaço neste aparelho',
          texto: 'Libere espaço para continuar guardando os registros se a internet cair.',
        }
      : {
          tom: 'sem', icone: 'sd_card_alert', titulo: 'Não foi possível guardar neste aparelho',
          texto: 'Libere espaço. Não feche esta página até os registros serem enviados.',
        };
  });

  verPendentes(): void {
    this.dialog.open(RegistrosAparelhoDialogComponent, registrosAparelhoConfig({ timeZoneId: this.timeZoneId() }));
  }
}
