import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef, type MatDialogConfig } from '@angular/material/dialog';
import { catchError, debounce, of, switchMap, tap, timer } from 'rxjs';

import { formatPlacaDisplay } from '../../../cadastro/utils/placa-br';
import { SituacaoLeitura, type LeituraPlaca } from '../../../configuracoes/models/vision.models';
import { VisionService } from '../../../configuracoes/services/vision.service';
import { horaLeitura, sentidoLeitura, situacaoLeitura } from './leitura-texto.util';

const POR_PAGINA = 12;
const ESPERA_DIGITACAO_MS = 350;

export interface LeiturasDialogData {
  cameras: { id: number; descricao: string }[];
  /** Abre já filtrado nesta câmera; `null` = todas. */
  cameraId: number | null;
  timeZoneId: string | null;
}

export function leiturasDialogConfig(data: LeiturasDialogData): MatDialogConfig<LeiturasDialogData> {
  return {
    data,
    panelClass: 'gts-dialog-main',
    ariaLabelledBy: 'leiturasTitulo',
    // É consulta, não formulário: Esc e clique fora fecham.
    disableClose: false,
    width: 'min(1080px, calc(100vw - 32px))',
    maxWidth: '100vw',
    height: 'min(860px, calc(100dvh - 32px))',
    maxHeight: '100dvh',
    // Pela câmera a pessoa quer ver os registros: não abre o teclado do celular.
    autoFocus: data.cameraId === null ? '#leiturasPlaca' : 'dialog',
    restoreFocus: true,
  };
}

/** Registros das câmeras com foto: busca por placa, por câmera e por sentido. */
@Component({
  selector: 'app-leituras-dialog',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './leituras-dialog.component.html',
  styleUrl: './leituras-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown)': 'tecla($event)' },
})
export class LeiturasDialogComponent {
  private readonly api = inject(VisionService);
  private readonly ref = inject<MatDialogRef<LeiturasDialogComponent>>(MatDialogRef);
  private readonly destroyRef = inject(DestroyRef);
  readonly data = inject<LeiturasDialogData>(MAT_DIALOG_DATA);

  readonly placa = signal('');
  readonly cameraId = signal(this.data.cameraId);
  readonly sentidoFiltro = signal<number | null>(null);
  readonly pagina = signal(1);
  private readonly recarga = signal(0);

  readonly leituras = signal<LeituraPlaca[]>([]);
  readonly total = signal(0);
  readonly carregando = signal(true);
  readonly falhou = signal(false);
  readonly totalPaginas = computed(() => Math.max(1, Math.ceil(this.total() / POR_PAGINA)));
  readonly esqueletos = Array.from({ length: 8 }, (_, i) => i);

  /** Posição, na página atual, da leitura aberta em tamanho grande. */
  readonly abertaIdx = signal<number | null>(null);
  readonly aberta = computed(() => {
    const i = this.abertaIdx();
    return i === null ? null : (this.leituras()[i] ?? null);
  });

  /** O endereço da foto vence: na primeira falha pede outro; na segunda, mostra que não há foto. */
  private readonly fotosRenovadas = new Set<number>();

  readonly sentido = sentidoLeitura;
  readonly situacao = situacaoLeitura;
  readonly formatar = (placa: string) => formatPlacaDisplay(placa) || placa;

  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    // No celular a câmera escolhida pode estar fora da faixa visível dos filtros.
    afterNextRender(() =>
      el.querySelector('.lei-chips--cameras [aria-pressed=true]')?.scrollIntoView?.({ inline: 'center', block: 'nearest' })
    );

    const filtro = computed(() => ({
      placa: this.placa().trim(),
      cameraId: this.cameraId(),
      sentido: this.sentidoFiltro(),
      numeroPagina: this.pagina(),
      recarga: this.recarga(),
    }));
    let placaAnterior = '';
    toObservable(filtro)
      .pipe(
        tap(() => this.carregando.set(true)),
        // Só a digitação espera; trocar de câmera ou de página responde na hora.
        debounce((f) => timer(f.placa === placaAnterior ? 0 : ESPERA_DIGITACAO_MS)),
        switchMap(({ placa, cameraId, sentido, numeroPagina }) => {
          placaAnterior = placa;
          return this.api
            .listarLeituras({ placa, cameraId, sentido, numeroPagina, tamanhoPagina: POR_PAGINA, incluirFoto: true })
            .pipe(catchError(() => of(null)));
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((p) => {
        this.carregando.set(false);
        this.falhou.set(p === null);
        this.fotosRenovadas.clear();
        this.leituras.set(p?.data ?? []);
        this.total.set(p?.rowCount ?? 0);
      });
  }

  buscarPlaca(texto: string): void {
    this.pagina.set(1);
    this.placa.set(texto.toUpperCase());
  }

  filtrarCamera(id: number | null): void {
    this.pagina.set(1);
    this.cameraId.set(id);
  }

  filtrarSentido(sentido: number | null): void {
    this.pagina.set(1);
    this.sentidoFiltro.set(sentido);
  }

  recarregar(): void {
    this.recarga.update((n) => n + 1);
  }

  fechar(): void {
    this.ref.close();
  }

  abrir(indice: number): void {
    this.abertaIdx.set(indice);
    // Com a foto aberta, Esc volta para a lista em vez de fechar tudo.
    this.ref.disableClose = true;
  }

  voltar(): void {
    const id = this.aberta()?.id;
    this.abertaIdx.set(null);
    this.ref.disableClose = false;
    setTimeout(() => document.getElementById(`leitura-${id}`)?.focus());
  }

  mover(passo: number): void {
    const i = (this.abertaIdx() ?? 0) + passo;
    if (i >= 0 && i < this.leituras().length) this.abertaIdx.set(i);
  }

  tecla(e: KeyboardEvent): void {
    if (this.abertaIdx() === null) return;
    if (e.key === 'Escape') {
      e.stopPropagation();
      this.voltar();
    } else if (e.key === 'ArrowLeft') this.mover(-1);
    else if (e.key === 'ArrowRight') this.mover(1);
  }

  fotoFalhou(l: LeituraPlaca): void {
    // Endereço igual ao que falhou não recarrega a imagem: conta como sem foto.
    const trocar = (nova: string | null) => {
      const fotoUrl = nova === l.fotoUrl ? null : nova;
      this.leituras.update((lista) => lista.map((x) => (x.id === l.id ? { ...x, fotoUrl } : x)));
    };
    if (this.fotosRenovadas.has(l.id)) return trocar(null);
    this.fotosRenovadas.add(l.id);
    this.api
      .obterFoto(l.id)
      .pipe(
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(trocar);
  }

  hora(utc: string): string {
    return horaLeitura(utc, this.data.timeZoneId);
  }

  confianca(l: LeituraPlaca): string {
    return `${Math.round(l.confianca * 100)}%`;
  }

  tom(l: LeituraPlaca): string {
    switch (l.situacao) {
      case SituacaoLeitura.EntradaAutomatica:
      case SituacaoLeitura.NoPatio:
        return 'ok';
      case SituacaoLeitura.Agendado:
        return 'info';
      case SituacaoLeitura.VeiculoCadastrado:
        return 'neutro';
      default:
        return 'alerta';
    }
  }
}
