import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef, type MatDialogConfig } from '@angular/material/dialog';
import { catchError, EMPTY, of, switchMap, tap, timer } from 'rxjs';

import { PlacaComponent } from '../../../../shared/ui/placa/placa.component';
import { formatPlacaDisplay } from '../../../cadastro/utils/placa-br';
import { SituacaoLeitura, type LeituraPlaca } from '../../../configuracoes/models/vision.models';
import { VisionService } from '../../../configuracoes/services/vision.service';
import { horaLeitura, sentidoLeitura, situacaoLeitura } from './leitura-texto.util';
import { CampoBuscaComponent } from '../../../../shared/ui/campo-busca/campo-busca.component';

const POR_PAGINA = 10;
/** De quanto em quanto tempo procura as fotos que ainda estão subindo. */
const ESPERA_FOTO_MS = 8_000;

interface LeiturasFiltro {
  placa: string;
  cameraId: number | null;
  sentido: number | null;
}

const FILTRO_VAZIO: LeiturasFiltro = { placa: '', cameraId: null, sentido: null };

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
  imports: [CampoBuscaComponent, FormsModule, PlacaComponent],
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

  /** O que está nos campos; só vale para a lista depois de Buscar (a câmera busca na hora). */
  readonly campos = signal<LeiturasFiltro>({ ...FILTRO_VAZIO, cameraId: this.data.cameraId });
  /** O que a lista mostra: trocar de página não leva junto um campo ainda não buscado. */
  readonly filtro = signal<LeiturasFiltro>(this.campos());
  readonly temFiltro = (f: LeiturasFiltro) => !!f.placa || f.cameraId !== null || f.sentido !== null;
  readonly pagina = signal(1);
  private readonly recarga = signal(0);

  readonly leituras = signal<LeituraPlaca[]>([]);
  readonly total = signal(0);
  readonly carregando = signal(true);
  readonly falhou = signal(false);
  readonly totalPaginas = computed(() => Math.max(1, Math.ceil(this.total() / POR_PAGINA)));
  readonly primeiro = computed(() => (this.pagina() - 1) * POR_PAGINA + 1);
  readonly ultimo = computed(() => this.primeiro() + this.leituras().length - 1);
  readonly esqueletos = Array.from({ length: POR_PAGINA }, (_, i) => i);
  private readonly lista = viewChild<ElementRef<HTMLElement>>('lista');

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
    const consulta = computed(() => ({ ...this.filtro(), numeroPagina: this.pagina(), recarga: this.recarga() }));
    toObservable(consulta)
      .pipe(
        tap(() => this.carregando.set(true)),
        switchMap(({ placa, cameraId, sentido, numeroPagina }) =>
          this.api
            .listarLeituras({ placa, cameraId, sentido, numeroPagina, tamanhoPagina: POR_PAGINA, incluirFoto: true })
            .pipe(catchError(() => of(null)))
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((p) => {
        this.carregando.set(false);
        this.falhou.set(p === null);
        this.fotosRenovadas.clear();
        this.leituras.set(p?.data ?? []);
        this.total.set(p?.rowCount ?? 0);
      });

    // Só troca a foto das leituras que esperam: a lista não muda de lugar debaixo de quem está olhando.
    toObservable(this.leituras)
      .pipe(
        switchMap((lista) => (lista.some((l) => l.fotoSalvando) ? timer(ESPERA_FOTO_MS) : EMPTY)),
        switchMap(() =>
          this.api
            .listarLeituras({ ...this.filtro(), numeroPagina: this.pagina(), tamanhoPagina: POR_PAGINA, incluirFoto: true })
            .pipe(catchError(() => of(null)))
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((p) => {
        const novas = new Map(p?.data.map((l) => [l.id, l]));
        this.leituras.update((lista) => lista.map((l) => (l.fotoSalvando ? (novas.get(l.id) ?? { ...l }) : l)));
      });
  }

  editar(campos: Partial<LeiturasFiltro>): void {
    this.campos.update((c) => ({ ...c, ...campos }));
  }

  escolherCamera(cameraId: number | null): void {
    this.editar({ cameraId });
    this.buscar();
  }

  buscar(): void {
    const campos = this.campos();
    this.filtro.set({ ...campos, placa: campos.placa.trim().toUpperCase() });
    this.irParaPagina(1);
  }

  limpar(): void {
    this.campos.set(FILTRO_VAZIO);
    this.buscar();
  }

  irParaPagina(pagina: number): void {
    this.pagina.set(pagina);
    const lista = this.lista()?.nativeElement;
    if (lista) lista.scrollTop = 0;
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
    if (l.resultado) return 'ok';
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
