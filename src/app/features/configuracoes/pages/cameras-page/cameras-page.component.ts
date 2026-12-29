import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { catchError, exhaustMap, filter, finalize, forkJoin, map, of, switchMap, timer } from 'rxjs';

import { environment } from '../../../../../environments/environment';
import { ToastService } from '../../../../core/api/services/toast.service';
import { CabecalhoPaginaComponent } from '../../../../shared/ui/cabecalho-pagina/cabecalho-pagina.component';
import { mensagemErroApi } from '../../../../shared/utils/mensagem-erro-api';
import { abrirConfirmacaoCadastro } from '../../../cadastro/components/cadastro-confirm-dialog/cadastro-confirm-dialog.component';
import {
  SentidoCamera,
  TipoFonteCamera,
  type VisionAgente,
  type VisionCamera,
  type VisionCameraInput,
  type VisionFonteDetectada,
} from '../../models/vision.models';
import { avisoNomeRepetido } from '../../models/camera-nome.util';
import { estadoCamera } from '../../models/estado-camera.util';
import { sentidoLeitura } from '../../../movimentos/components/leituras-dialog/leitura-texto.util';
import { camerasDoAparelho } from '../../../leitura-placas/aparelho';
import { NovaCameraAparelhoComponent } from '../../../leitura-placas/nova-camera-aparelho.component';
import { VisionService } from '../../services/vision.service';

const INTERVALO_MS = 10_000;

/** Configurações → Câmeras: só cadastro e ajustes. O acompanhamento fica em Entrada e saída. */
@Component({
  selector: 'app-cameras-page',
  standalone: true,
  imports: [CabecalhoPaginaComponent, NovaCameraAparelhoComponent, ReactiveFormsModule],
  templateUrl: './cameras-page.component.html',
  styleUrls: ['./cameras-page.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CamerasPageComponent implements OnInit {
  private readonly api = inject(VisionService);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(MatDialog);
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly Sentido = SentidoCamera;
  readonly TipoFonte = TipoFonteCamera;

  readonly agentes = signal<VisionAgente[]>([]);
  readonly cameras = signal<VisionCamera[]>([]);
  readonly carregando = signal(true);
  readonly erro = signal('');
  readonly salvando = signal(false);
  /** Agente recém-criado ou com chave nova: única vez em que a chave aparece. */
  readonly chaveNova = signal<VisionAgente | null>(null);
  readonly aba = signal<'cameras' | 'computadores'>('cameras');
  /** Painel lateral; `null` = fechado. */
  readonly painel = signal<'escolher' | 'aparelho' | 'nova' | 'editar' | null>(null);
  private readonly painelLateral = viewChild<ElementRef<HTMLElement>>('painelLateral');
  readonly sentidos = [SentidoCamera.Entrada, SentidoCamera.Saida, SentidoCamera.EntradaSaida];
  readonly sentido = sentidoLeitura;
  /** Câmera do navegador que passa a ser lida por este aparelho. */
  readonly vinculandoId = signal<number | null>(null);
  /** `null` = formulário fechado; id 0 = câmera nova. */
  readonly editandoId = signal<number | null>(null);
  readonly editando = computed(() => this.cameras().find((c) => c.id === this.editandoId()) ?? null);
  readonly editandoNavegador = computed(() => this.editando()?.tipoFonte === TipoFonteCamera.Navegador);
  readonly agenteSelecionado = signal(0);
  readonly fontes = computed(
    () => this.agentes().find((a) => a.id === this.agenteSelecionado())?.fontesDetectadas ?? []
  );

  readonly agenteForm = this.fb.nonNullable.group({
    descricao: ['', [Validators.required, Validators.maxLength(100)]],
  });

  readonly form = this.fb.group({
    descricao: this.fb.nonNullable.control('', [Validators.required, Validators.maxLength(100)]),
    agenteId: this.fb.nonNullable.control(0, Validators.min(1)),
    sentido: this.fb.nonNullable.control<number>(SentidoCamera.Entrada),
    tipoFonte: this.fb.nonNullable.control<number>(TipoFonteCamera.Rtsp),
    enderecoFonte: this.fb.nonNullable.control(''),
    ocrAtivo: this.fb.nonNullable.control(true),
    entradaAutomatica: this.fb.nonNullable.control(false),
    confiancaMinima: this.fb.nonNullable.control(85, [Validators.required, Validators.min(50), Validators.max(100)]),
    areaX: this.fb.control<number | null>(null, [Validators.min(0), Validators.max(99)]),
    areaY: this.fb.control<number | null>(null, [Validators.min(0), Validators.max(99)]),
    areaLargura: this.fb.control<number | null>(null, [Validators.min(1), Validators.max(100)]),
    areaAltura: this.fb.control<number | null>(null, [Validators.min(1), Validators.max(100)]),
  });

  ngOnInit(): void {
    this.form.controls.agenteId.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((id) => this.agenteSelecionado.set(id));

    timer(0, INTERVALO_MS)
      .pipe(
        filter(() => this.carregando() || !document.hidden),
        exhaustMap(() => this.buscar()),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe();
  }

  recarregar(): void {
    this.buscar().subscribe();
  }

  adicionarAgente(): void {
    const descricao = this.agenteForm.controls.descricao.value.trim();
    if (!descricao || this.salvando()) return;
    this.salvando.set(true);
    this.api
      .criarAgente(descricao)
      .pipe(finalize(() => this.salvando.set(false)))
      .subscribe({
        next: (a) => {
          this.agenteForm.reset();
          this.chaveNova.set(a);
          this.recarregar();
        },
        error: (err: unknown) => this.falhou(err, 'Não foi possível adicionar o computador.'),
      });
  }

  gerarChave(a: VisionAgente): void {
    this.confirmar(
      'Gerar chave nova?',
      `O computador "${a.descricao}" para de enviar leituras até ser reinstalado com a chave nova.`,
      'Gerar chave'
    )
      .pipe(switchMap(() => this.api.gerarNovaChave(a.id)))
      .subscribe({
        next: (novo) => this.chaveNova.set(novo),
        error: (err: unknown) => this.falhou(err, 'Não foi possível gerar a chave.'),
      });
  }

  removerAgente(a: VisionAgente): void {
    this.confirmar('Remover computador?', `"${a.descricao}" deixa de enviar leituras. O histórico é mantido.`, 'Remover')
      .pipe(switchMap(() => this.api.removerAgente(a.id)))
      .subscribe({
        next: () => {
          if (this.chaveNova()?.id === a.id) this.chaveNova.set(null);
          this.toast.success('Computador removido.');
          this.recarregar();
        },
        error: (err: unknown) => this.falhou(err, 'Não foi possível remover o computador.'),
      });
  }

  /** Comando único: baixa o agente do próprio sistema, pede administrador e instala. Leva a chave. */
  comandoInstalacao(a: VisionAgente): string {
    const api = `${location.origin}${environment.apiUrl}`;
    return [
      `$p = "$env:TEMP\\gtvision"`,
      `Invoke-WebRequest '${api}/api/vision/agente/instalador.zip' -OutFile "$p.zip" -UseBasicParsing`,
      `Expand-Archive "$p.zip" $p -Force`,
      `powershell -ExecutionPolicy RemoteSigned -File "$p\\instalar.ps1" -ApiUrl '${api}'` +
        ` -CodigoPatio '${a.codExportacao ?? ''}' -Chave '${a.chave ?? ''}'`,
    ].join('; ');
  }

  copiar(texto: string): void {
    navigator.clipboard?.writeText(texto).then(
      () => this.toast.success('Copiado.'),
      () => this.toast.error('Não foi possível copiar. Selecione o texto e copie.')
    );
  }

  /** A leitura acontece na tela da portaria, que fica aberta durante o trabalho. */
  abrirPortaria(): void {
    void this.router.navigateByUrl('/app/patio/entrada-saida');
  }

  adicionar(): void {
    this.aba.set('cameras');
    this.editandoId.set(null);
    this.abrirPainel('escolher');
  }

  fecharPainel(): void {
    this.painel.set(null);
    this.editandoId.set(null);
    this.vinculandoId.set(null);
  }

  icone(c: VisionCamera): string {
    if (c.tipoFonte === TipoFonteCamera.Navegador) return 'tablet_android';
    return c.tipoFonte === TipoFonteCamera.Usb ? 'photo_camera' : 'videocam';
  }

  origem(c: VisionCamera): string {
    if (c.tipoFonte === TipoFonteCamera.Navegador)
      return this.emOutroAparelho(c) ? 'Câmera de outro aparelho' : 'Câmera deste aparelho';
    return `${c.tipoFonte === TipoFonteCamera.Usb ? 'Câmera USB' : 'Câmera de rede'} · ${c.agenteDescricao}`;
  }

  /** Câmera de rede ou USB precisa de um computador que a leia. */
  novaCamera(): void {
    if (!this.agentes().length) {
      this.fecharPainel();
      this.aba.set('computadores');
      this.toast.show('Adicione primeiro o computador que vai ler a câmera.');
      return;
    }
    this.form.controls.agenteId.enable();
    this.form.reset({ agenteId: this.agentes()[0]?.id ?? 0 });
    this.editandoId.set(0);
    this.painel.set('nova');
  }

  editar(c: VisionCamera): void {
    // Câmera do navegador não tem computador: campo desligado não trava o formulário.
    if (c.tipoFonte === TipoFonteCamera.Navegador) this.form.controls.agenteId.disable();
    else this.form.controls.agenteId.enable();
    this.form.reset({
      ...c,
      agenteId: c.agenteId ?? 0,
      // USB mostra o índice. Na rede o endereço tem senha: não volta do servidor, e vazio mantém o atual.
      enderecoFonte: c.tipoFonte === TipoFonteCamera.Usb ? c.enderecoExibicao : '',
      confiancaMinima: Math.round(c.confiancaMinima * 100),
      areaX: percentual(c.areaX),
      areaY: percentual(c.areaY),
      areaLargura: percentual(c.areaLargura),
      areaAltura: percentual(c.areaAltura),
    });
    this.vinculandoId.set(null);
    this.editandoId.set(c.id);
    this.abrirPainel('editar');
  }

  usarFonte(f: VisionFonteDetectada): void {
    this.form.patchValue({
      tipoFonte: f.tipo,
      enderecoFonte: f.tipo === TipoFonteCamera.Usb ? f.endereco : `rtsp://USUARIO:SENHA@${f.endereco}:554/`,
      descricao: this.form.controls.descricao.value || f.nome,
    });
  }

  salvar(): void {
    this.form.markAllAsTouched();
    const id = this.editandoId();
    if (this.form.invalid || this.salvando() || id === null) return;

    const v = this.form.getRawValue();
    const endereco = v.enderecoFonte.trim();
    const trocouTipo = !!this.editando() && this.editando()!.tipoFonte !== v.tipoFonte;
    if (!endereco && (id === 0 || trocouTipo)) {
      this.toast.error('Informe o endereço da câmera.');
      return;
    }
    if (endereco.includes('USUARIO:SENHA@')) {
      this.toast.error('Troque USUARIO:SENHA pelo usuário e senha da câmera.');
      return;
    }
    const area = [v.areaX, v.areaY, v.areaLargura, v.areaAltura];
    if (area.some((n) => n === null) && area.some((n) => n !== null)) {
      this.toast.error('Preencha os quatro campos da área da pista ou deixe todos vazios.');
      return;
    }

    const input: VisionCameraInput = {
      ...v,
      descricao: v.descricao.trim(),
      entradaAutomatica: v.entradaAutomatica && v.sentido !== SentidoCamera.Saida,
      enderecoFonte: endereco,
      confiancaMinima: v.confiancaMinima / 100,
      areaX: fracao(v.areaX),
      areaY: fracao(v.areaY),
      areaLargura: fracao(v.areaLargura),
      areaAltura: fracao(v.areaAltura),
    };
    this.salvando.set(true);
    this.api
      .salvarCamera(id || null, input)
      .pipe(finalize(() => this.salvando.set(false)))
      .subscribe({
        next: (salva) => {
          this.fecharPainel();
          const aviso = avisoNomeRepetido(input.descricao, salva?.descricao);
          if (aviso) this.toast.show(aviso);
          else this.toast.success('Câmera salva.');
          this.recarregar();
        },
        error: (err: unknown) => this.falhou(err, 'Não foi possível salvar a câmera.'),
      });
  }

  emOutroAparelho(c: VisionCamera): boolean {
    return c.tipoFonte === TipoFonteCamera.Navegador && !(c.enderecoExibicao in camerasDoAparelho());
  }

  removerCamera(c: VisionCamera): void {
    this.confirmar('Remover câmera?', `"${c.descricao}" deixa de ler placas. O histórico é mantido.`, 'Remover')
      .pipe(switchMap(() => this.api.removerCamera(c.id)))
      .subscribe({
        next: () => {
          this.fecharPainel();
          this.toast.success('Câmera removida.');
          this.recarregar();
        },
        error: (err: unknown) => this.falhou(err, 'Não foi possível remover a câmera.'),
      });
  }

  readonly estadoCamera = estadoCamera;

  /** Em tela estreita o painel fica abaixo da lista: leva o foco até ele. */
  private abrirPainel(modo: 'escolher' | 'editar'): void {
    this.painel.set(modo);
    setTimeout(() => this.painelLateral()?.nativeElement.focus());
  }

  private buscar() {
    return forkJoin({ agentes: this.api.listarAgentes(), cameras: this.api.listarCameras() }).pipe(
      map(({ agentes, cameras }) => {
        this.agentes.set(agentes);
        this.cameras.set(cameras);
        this.erro.set('');
      }),
      catchError((err: unknown) => {
        this.erro.set(mensagemErroApi(err, 'Não foi possível carregar as câmeras.'));
        return of(undefined);
      }),
      finalize(() => this.carregando.set(false))
    );
  }

  private confirmar(titulo: string, mensagem: string, confirmLabel: string) {
    return abrirConfirmacaoCadastro(this.dialog, { titulo, mensagem, confirmLabel }).pipe(filter(Boolean));
  }

  private falhou(err: unknown, fallback: string): void {
    this.toast.error(mensagemErroApi(err, fallback));
  }
}

const percentual = (n: number | null): number | null => (n === null ? null : Math.round(n * 100));
const fracao = (n: number | null): number | null => (n === null ? null : n / 100);
