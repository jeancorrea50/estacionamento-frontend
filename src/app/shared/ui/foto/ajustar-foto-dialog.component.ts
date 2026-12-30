import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import {
  ENQUADRAMENTO_INICIAL,
  Enquadramento,
  FOTO_LIMITES,
  FotoPronta,
  TipoFoto,
  abrirFoto,
  calcularRecorte,
  desenharRecorte,
  dimensaoDe,
  dimensaoFinal,
  gerarFoto,
  girada,
  tamanhoLegivel,
} from './foto.util';

interface AjustarFotoData {
  foto: ImageBitmap;
  tipo: TipoFoto;
  bytesOriginais: number;
}

const ZOOM_MAXIMO = 4;
const LADO_PREVIA = 720;
const ESPERA_CALCULO_MS = 250;

/** Posiciona, aproxima e gira a foto, mostrando o tamanho original e o que será salvo. */
@Component({
  selector: 'app-ajustar-foto-dialog',
  imports: [MatDialogModule],
  templateUrl: './ajustar-foto-dialog.component.html',
  styleUrl: './ajustar-foto-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AjustarFotoDialogComponent implements OnDestroy {
  private readonly ref = inject<MatDialogRef<AjustarFotoDialogComponent, File>>(MatDialogRef);
  private readonly data = inject<AjustarFotoData>(MAT_DIALOG_DATA);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('previa');

  private readonly dimensao = dimensaoDe(this.data.foto);
  readonly zoomMaximo = ZOOM_MAXIMO;
  readonly quadrada = FOTO_LIMITES[this.data.tipo].quadrada;
  readonly original = `${this.data.foto.width} × ${this.data.foto.height} · ${tamanhoLegivel(this.data.bytesOriginais)}`;

  readonly enquadramento = signal<Enquadramento>(ENQUADRAMENTO_INICIAL);
  readonly pronta = signal<FotoPronta | null>(null);
  readonly erro = signal<string | null>(null);
  readonly proporcao = computed(() => {
    if (this.quadrada) return 1;
    const d = girada(this.dimensao, this.enquadramento().giros);
    return d.largura / d.altura;
  });
  readonly resultado = computed(() => {
    const p = this.pronta();
    if (!p) return null;
    const formato = p.arquivo.type === 'image/webp' ? 'WebP' : 'JPG';
    return `${p.largura} × ${p.altura} · ${tamanhoLegivel(p.arquivo.size)} · ${formato}`;
  });

  private readonly dedos = new Map<number, { x: number; y: number }>();
  private espera?: ReturnType<typeof setTimeout>;
  private versao = 0;

  constructor() {
    effect(() => {
      const e = this.enquadramento();
      const recorte = calcularRecorte(this.dimensao, e, this.quadrada);
      desenharRecorte(
        this.canvas().nativeElement,
        this.data.foto,
        e.giros,
        recorte,
        dimensaoFinal(recorte, LADO_PREVIA),
      );
      this.agendarCalculo(e);
    });
  }

  ngOnDestroy(): void {
    clearTimeout(this.espera);
    this.versao++;
  }

  zoom(valor: number): void {
    this.aplicar({ zoom: Math.min(ZOOM_MAXIMO, Math.max(1, valor)) });
  }

  girar(): void {
    const e = this.enquadramento();
    // O ponto central acompanha a volta de 90° no sentido horário.
    this.aplicar({ giros: (e.giros + 1) % 4, centroX: 1 - e.centroY, centroY: e.centroX });
  }

  tocar(ev: PointerEvent): void {
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    this.dedos.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  }

  mover(ev: PointerEvent): void {
    const antes = this.dedos.get(ev.pointerId);
    if (!antes) return;
    const agora = { x: ev.clientX, y: ev.clientY };
    const outro = [...this.dedos].find(([id]) => id !== ev.pointerId)?.[1];
    this.dedos.set(ev.pointerId, agora);

    if (outro) {
      const distancia = (p: { x: number; y: number }) => Math.hypot(p.x - outro.x, p.y - outro.y);
      this.zoom((this.enquadramento().zoom * distancia(agora)) / Math.max(1, distancia(antes)));
      return;
    }
    const tela = this.canvas().nativeElement.getBoundingClientRect();
    this.deslocar((antes.x - agora.x) / tela.width, (antes.y - agora.y) / tela.height);
  }

  soltar(ev: PointerEvent): void {
    this.dedos.delete(ev.pointerId);
  }

  rolar(ev: WheelEvent): void {
    ev.preventDefault();
    this.zoom(this.enquadramento().zoom * (ev.deltaY < 0 ? 1.1 : 1 / 1.1));
  }

  tecla(ev: KeyboardEvent): void {
    const passos: Record<string, [number, number]> = {
      ArrowLeft: [-0.05, 0],
      ArrowRight: [0.05, 0],
      ArrowUp: [0, -0.05],
      ArrowDown: [0, 0.05],
    };
    const passo = passos[ev.key];
    if (!passo) return;
    ev.preventDefault();
    this.deslocar(...passo);
  }

  confirmar(): void {
    const p = this.pronta();
    if (p) this.ref.close(p.arquivo);
  }

  /** `dx` e `dy` são frações da área visível. */
  private deslocar(dx: number, dy: number): void {
    const r = calcularRecorte(this.dimensao, this.enquadramento(), this.quadrada);
    const d = girada(this.dimensao, this.enquadramento().giros);
    this.aplicar({
      centroX: (r.x + r.largura / 2 + dx * r.largura) / d.largura,
      centroY: (r.y + r.altura / 2 + dy * r.altura) / d.altura,
    });
  }

  /** Guarda o centro já limitado, para a foto não "travar" depois de arrastar além da borda. */
  private aplicar(mudanca: Partial<Enquadramento>): void {
    const e = { ...this.enquadramento(), ...mudanca };
    const r = calcularRecorte(this.dimensao, e, this.quadrada);
    const d = girada(this.dimensao, e.giros);
    this.enquadramento.set({
      ...e,
      centroX: (r.x + r.largura / 2) / d.largura,
      centroY: (r.y + r.altura / 2) / d.altura,
    });
  }

  private agendarCalculo(e: Enquadramento): void {
    clearTimeout(this.espera);
    const versao = ++this.versao;
    this.pronta.set(null);
    this.erro.set(null);
    this.espera = setTimeout(() => {
      gerarFoto(this.data.foto, this.data.tipo, e).then(
        (p) => versao === this.versao && this.pronta.set(p),
        (err: Error) => versao === this.versao && this.erro.set(err.message),
      );
    }, ESPERA_CALCULO_MS);
  }
}

/** Abre a foto escolhida para ajuste. Devolve `null` quando a pessoa cancela; lança erro se o arquivo não abrir. */
export async function ajustarFoto(
  dialog: MatDialog,
  arquivo: File,
  tipo: TipoFoto,
): Promise<File | null> {
  const foto = await abrirFoto(arquivo);
  try {
    const ref = dialog.open<AjustarFotoDialogComponent, AjustarFotoData, File>(
      AjustarFotoDialogComponent,
      {
        width: '560px',
        maxWidth: '96vw',
        maxHeight: '100dvh',
        autoFocus: 'dialog',
        disableClose: true,
        panelClass: 'gts-dialog-main',
        data: { foto, tipo, bytesOriginais: arquivo.size },
      },
    );
    return (await firstValueFrom(ref.afterClosed())) ?? null;
  } finally {
    foto.close();
  }
}
