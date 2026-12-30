import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  TemplateRef,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { ToastService } from '../../../core/api/services/toast.service';
import { ajustarFoto } from './ajustar-foto-dialog.component';
import { FOTO_LIMITES, FOTO_TIPOS_ACEITOS, TipoFoto, tamanhoLegivel } from './foto.util';

/**
 * Foto de cadastro: avatar redondo (usuário e motorista) ou quadro (CNH).
 * Escolhe, ajusta e reduz; quem usa o campo é que envia o arquivo de `escolhida`.
 */
@Component({
  selector: 'app-campo-foto',
  imports: [MatDialogModule],
  templateUrl: './campo-foto.component.html',
  styleUrl: './campo-foto.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.cf--avatar]': 'avatar()' },
})
export class CampoFotoComponent {
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);

  readonly tipo = input.required<TipoFoto>();
  /** Nome da foto nos textos: "Foto do motorista", "Foto da CNH"… */
  readonly rotulo = input('Foto');
  readonly url = input<string | null>(null);
  readonly podeEscolher = input(true);
  readonly podeRemover = input(true);
  readonly ocupada = input(false);

  readonly escolhida = output<File>();
  readonly remover = output<void>();

  readonly aceitos = FOTO_TIPOS_ACEITOS;
  readonly avatar = computed(() => FOTO_LIMITES[this.tipo()].quadrada);
  readonly limite = computed(() => {
    const l = FOTO_LIMITES[this.tipo()];
    const lado = l.quadrada ? `${l.ladoMaximo} × ${l.ladoMaximo}` : `${l.ladoMaximo} px`;
    return `Reduzida para até ${lado} e ${tamanhoLegivel(l.bytesMaximos)}`;
  });
  /** Link vencido ou arquivo ausente: volta ao desenho padrão até chegar outro link. */
  readonly falhou = linkedSignal({ source: this.url, computation: () => false });
  readonly temFoto = computed(() => !!this.url());
  readonly abrindo = signal(false);
  readonly bloqueada = computed(() => this.ocupada() || this.abrindo());

  private readonly galeria = viewChild<ElementRef<HTMLInputElement>>('galeria');
  private readonly camera = viewChild<ElementRef<HTMLInputElement>>('camera');
  private readonly origem = viewChild.required<TemplateRef<unknown>>('origem');
  private readonly ampliada = viewChild.required<TemplateRef<unknown>>('ampliada');
  private painel?: MatDialogRef<unknown>;

  /** No celular pergunta a origem (câmera ou galeria); no computador abre direto os arquivos. */
  escolher(): void {
    if (this.bloqueada()) return;
    if (!window.matchMedia('(pointer: coarse)').matches) {
      this.abrirSeletor('galeria');
      return;
    }
    this.painel = this.dialog.open(this.origem(), {
      width: '100vw',
      maxWidth: '100vw',
      position: { bottom: '0' },
      autoFocus: 'dialog',
      panelClass: 'gts-dialog-folha',
      ariaLabel: this.rotulo(),
    });
  }

  /** Precisa rodar dentro do toque: o navegador só abre a câmera com gesto da pessoa. */
  abrirSeletor(qual: 'galeria' | 'camera'): void {
    (qual === 'camera' ? this.camera() : this.galeria())?.nativeElement.click();
    this.painel?.close();
  }

  removerPeloPainel(): void {
    this.painel?.close();
    this.remover.emit();
  }

  ampliar(): void {
    this.dialog.open(this.ampliada(), {
      maxWidth: '96vw',
      maxHeight: '96dvh',
      autoFocus: 'dialog',
      ariaLabel: this.rotulo(),
    });
  }

  async aoEscolher(ev: Event): Promise<void> {
    const campo = ev.target as HTMLInputElement;
    const arquivo = campo.files?.[0];
    campo.value = '';
    if (!arquivo || this.bloqueada()) return;
    this.abrindo.set(true);
    try {
      const pronta = await ajustarFoto(this.dialog, arquivo, this.tipo());
      if (pronta) this.escolhida.emit(pronta);
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : 'Não foi possível abrir a foto.');
    } finally {
      this.abrindo.set(false);
    }
  }
}
