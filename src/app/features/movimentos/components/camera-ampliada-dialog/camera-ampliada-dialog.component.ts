import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  type Signal,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChildren,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MAT_DIALOG_DATA, MatDialogRef, type MatDialogConfig } from '@angular/material/dialog';
import { catchError, map, of, startWith, switchMap } from 'rxjs';

import { PlacaComponent } from '../../../../shared/ui/placa/placa.component';
import { estadoCamera } from '../../../configuracoes/models/estado-camera.util';
import type { LeituraPlaca, VisionCamera } from '../../../configuracoes/models/vision.models';
import { VisionService } from '../../../configuracoes/services/vision.service';
import { horaLeitura, sentidoLeitura } from '../leituras-dialog/leitura-texto.util';

/** Imagem ao vivo que a tela já mostra. */
export type FonteCamera = { stream: MediaStream } | { url: string } | null;

export interface CameraAmpliadaData {
  cameraId: number;
  /** A mesma lista da tela: o estado e a última placa continuam atualizando. */
  cameras: Signal<VisionCamera[]>;
  fonte: (c: VisionCamera) => FonteCamera;
  /** Imagem pequena já aberta na tela, para a miniatura. */
  quadro: (cameraId: number) => HTMLVideoElement | HTMLImageElement | null;
  timeZoneId: string | null;
}

const ARRASTO_MINIMO_PX = 50;

export function cameraAmpliadaConfig(data: CameraAmpliadaData): MatDialogConfig<CameraAmpliadaData> {
  return {
    data,
    panelClass: 'gts-dialog-camera',
    // O padrão do sistema trava o Esc e o clique fora; aqui não há nada a perder.
    disableClose: false,
    ariaLabelledBy: 'cameraAmpliadaTitulo',
    width: 'min(1080px, calc(100vw - 180px))',
    maxWidth: '100vw',
    maxHeight: '100dvh',
    autoFocus: 'dialog',
    restoreFocus: true,
  };
}

/** Câmera em tamanho grande, com troca entre as câmeras do pátio. A leitura continua por trás. */
@Component({
  selector: 'app-camera-ampliada-dialog',
  standalone: true,
  imports: [PlacaComponent],
  templateUrl: './camera-ampliada-dialog.component.html',
  styleUrl: './camera-ampliada-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.arrowleft)': 'trocar(-1)',
    '(document:keydown.arrowright)': 'trocar(1)',
  },
})
export class CameraAmpliadaDialogComponent {
  private readonly api = inject(VisionService);
  private readonly ref = inject<MatDialogRef<CameraAmpliadaDialogComponent, number>>(MatDialogRef);
  private readonly data = inject<CameraAmpliadaData>(MAT_DIALOG_DATA);

  readonly cameras = this.data.cameras;
  private readonly atualId = signal(this.data.cameraId);
  readonly indice = computed(() => Math.max(0, this.cameras().findIndex((c) => c.id === this.atualId())));
  readonly camera = computed<VisionCamera | undefined>(() => this.cameras()[this.indice()]);
  private readonly urlComFalha = signal<string | null>(null);

  // Só muda quando a imagem muda: a lista é atualizada a cada consulta e o vídeo não pode recomeçar.
  private readonly fonte = computed(
    () => {
      const c = this.camera();
      return c ? this.data.fonte(c) : null;
    },
    { equal: mesmaFonte }
  );
  readonly stream = computed(() => {
    const f = this.fonte();
    return f && 'stream' in f ? f.stream : null;
  });
  readonly url = computed(() => {
    const f = this.fonte();
    return f && 'url' in f && f.url !== this.urlComFalha() ? f.url : null;
  });
  readonly aoVivo = computed(() => !!this.stream() || !!this.url());

  /** Sem vídeo, a foto da última placa. */
  readonly ultimaFoto = signal<LeituraPlaca | null>(null);
  readonly buscandoFoto = signal(false);

  private readonly miniaturas = viewChildren<ElementRef<HTMLCanvasElement>>('miniatura');
  private arrastoX: number | null = null;

  readonly estado = estadoCamera;
  readonly sentido = sentidoLeitura;

  constructor() {
    const semVideo = computed(() => (this.aoVivo() ? null : (this.camera()?.id ?? null)));
    toObservable(semVideo)
      .pipe(
        switchMap((cameraId) =>
          cameraId === null
            ? of({ buscando: false, foto: null })
            : this.api.listarLeituras({ cameraId, incluirFoto: true, numeroPagina: 1, tamanhoPagina: 5 }).pipe(
                map(({ data }) => ({ buscando: false, foto: data.find((l) => l.fotoUrl) ?? null })),
                catchError(() => of({ buscando: false, foto: null })),
                startWith({ buscando: true, foto: null })
              )
        ),
        takeUntilDestroyed()
      )
      .subscribe(({ buscando, foto }) => {
        this.buscandoFoto.set(buscando);
        this.ultimaFoto.set(foto);
      });

    // Câmera removida com a janela aberta.
    effect(() => {
      if (!this.cameras().length) untracked(() => this.ref.close());
    });

    afterNextRender(() => this.desenharMiniaturas());
    const timer = setInterval(() => this.desenharMiniaturas(), 2_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  mostrar(id: number): void {
    this.urlComFalha.set(null);
    this.atualId.set(id);
  }

  trocar(passo: 1 | -1): void {
    const lista = this.cameras();
    if (lista.length < 2) return;
    this.mostrar(lista[(this.indice() + passo + lista.length) % lista.length].id);
  }

  videoFalhou(url: string): void {
    this.urlComFalha.set(url);
  }

  arrastar(e: PointerEvent): void {
    this.arrastoX = e.clientX;
  }

  soltar(e: PointerEvent): void {
    const andou = this.arrastoX === null ? 0 : e.clientX - this.arrastoX;
    this.arrastoX = null;
    if (Math.abs(andou) >= ARRASTO_MINIMO_PX) this.trocar(andou < 0 ? 1 : -1);
  }

  hora(utc: string): string {
    return horaLeitura(utc, this.data.timeZoneId, false);
  }

  fechar(): void {
    this.ref.close();
  }

  /** Fecha e abre os registros da câmera mostrada. */
  verRegistros(): void {
    this.ref.close(this.camera()?.id);
  }

  /** Copia o quadro que a tela já tem: abrir outro vídeo por miniatura pesaria no computador da portaria. */
  private desenharMiniaturas(): void {
    this.miniaturas().forEach(({ nativeElement: canvas }) => {
      const origem = this.data.quadro(Number(canvas.dataset['camera']));
      const largura = origem instanceof HTMLVideoElement ? origem.videoWidth : origem?.naturalWidth;
      if (origem && largura) canvas.getContext('2d')?.drawImage(origem, 0, 0, canvas.width, canvas.height);
    });
  }
}

function mesmaFonte(a: FonteCamera, b: FonteCamera): boolean {
  if (!a || !b) return a === b;
  if ('stream' in a) return 'stream' in b && a.stream === b.stream;
  return 'url' in b && a.url === b.url;
}
