import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';

import { ToastService } from '../../core/api/services/toast.service';
import { mensagemErroApi } from '../../shared/utils/mensagem-erro-api';
import {
  SentidoCamera,
  TipoFonteCamera,
  type VisionCamera,
} from '../configuracoes/models/vision.models';
import { avisoNomeRepetido } from '../configuracoes/models/camera-nome.util';
import { VisionService } from '../configuracoes/services/vision.service';
import {
  abrirCamera,
  mensagemErroCamera,
  novoIdentificador,
  pararCamera,
  vincularCamera,
  type Dispositivo,
} from './aparelho';

/** Cadastra a câmera do celular ou a webcam e deixa este navegador lendo por ela. */
@Component({
  selector: 'app-nova-camera-aparelho',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './nova-camera-aparelho.component.html',
  styleUrl: './nova-camera-aparelho.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NovaCameraAparelhoComponent implements OnDestroy {
  private readonly api = inject(VisionService);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(FormBuilder);
  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');

  /** Câmera já cadastrada que passa a ser lida aqui; sem ela, cadastra uma nova. */
  readonly camera = input<VisionCamera | null>(null);
  readonly pronta = output<void>();
  readonly cancelada = output<void>();

  readonly Sentido = SentidoCamera;
  readonly dispositivos = signal<MediaDeviceInfo[]>([]);
  readonly erro = signal('');
  readonly aberta = signal(false);
  readonly abrindo = signal(false);
  readonly salvando = signal(false);

  readonly form = this.fb.nonNullable.group({
    descricao: [celular() ? 'Celular' : 'Webcam', [Validators.required, Validators.maxLength(100)]],
    dispositivo: [''],
    sentido: [SentidoCamera.Entrada as number],
  });

  private stream: MediaStream | null = null;
  private destruido = false;

  ngOnDestroy(): void {
    this.destruido = true;
    pararCamera(this.stream);
  }

  /** O navegador só mostra o pedido de acesso e os nomes das câmeras depois que uma é aberta. */
  async abrir(): Promise<void> {
    if (this.abrindo()) return;
    this.abrindo.set(true);
    this.erro.set('');
    pararCamera(this.stream);
    try {
      this.stream = await abrirCamera(this.dispositivo());
      if (this.destruido) return pararCamera(this.stream);
      const lista = await navigator.mediaDevices.enumerateDevices();
      this.dispositivos.set(lista.filter((d) => d.kind === 'videoinput'));
      this.aberta.set(true);
      this.video()!.nativeElement.srcObject = this.stream;
    } catch (e) {
      this.erro.set(mensagemErroCamera(e));
    } finally {
      this.abrindo.set(false);
    }
  }

  salvar(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.salvando() || !this.aberta()) return;
    const v = this.form.getRawValue();
    const atual = this.camera();
    const identificador = novoIdentificador();
    this.salvando.set(true);
    this.api
      .salvarCamera(atual?.id ?? null, {
        descricao: atual?.descricao ?? v.descricao.trim(),
        agenteId: 0,
        sentido: atual?.sentido ?? v.sentido,
        tipoFonte: TipoFonteCamera.Navegador,
        enderecoFonte: identificador,
        ocrAtivo: atual?.ocrAtivo ?? true,
        entradaAutomatica: atual?.entradaAutomatica ?? false,
        confiancaMinima: atual?.confiancaMinima ?? 0.85,
        areaX: atual?.areaX ?? null,
        areaY: atual?.areaY ?? null,
        areaLargura: atual?.areaLargura ?? null,
        areaAltura: atual?.areaAltura ?? null,
      })
      .pipe(finalize(() => this.salvando.set(false)))
      .subscribe({
        next: (salva) => {
          const aviso = atual ? null : avisoNomeRepetido(v.descricao, salva?.descricao);
          if (aviso) this.toast.show(aviso);
          vincularCamera(identificador, this.dispositivo());
          // Solta a câmera antes de o leitor abri-la: alguns celulares não aceitam duas aberturas.
          pararCamera(this.stream);
          this.pronta.emit();
        },
        error: (err: unknown) =>
          this.toast.error(mensagemErroApi(err, 'Não foi possível salvar a câmera.')),
      });
  }

  private dispositivo(): Dispositivo {
    return this.form.controls.dispositivo.value || null;
  }
}

function celular(): boolean {
  return matchMedia('(pointer: coarse)').matches;
}
