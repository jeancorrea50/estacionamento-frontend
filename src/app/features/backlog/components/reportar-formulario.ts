import { Directive, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  catchError,
  debounceTime,
  distinctUntilChanged,
  firstValueFrom,
  map,
  of,
  switchMap,
} from 'rxjs';

import type { ApiError } from '../../../core/api/models';
import { ToastService } from '../../../core/api/services/toast.service';
import {
  AMBIENTES,
  SITUACOES,
  TIPOS,
  TipoChamado,
  rotuloDe,
  type ChamadoContato,
  type ChamadoCriar,
  type ChamadoSimilar,
} from '../models/chamado.models';
import { ChamadoApiService } from '../services/chamado-api.service';
import { ReportarService, modeloDe } from '../services/reportar.service';
import { erroContato } from '../utils/contato.util';
import { formatar, markdownParaHtml, type Formato } from '../utils/markdown.util';
import {
  MAX_ARQUIVOS,
  ehVideo,
  podeCapturarTela,
  prepararArquivo,
  tamanhoLegivel,
  type ArquivoMidia,
} from '../utils/midia.util';
import { telasDoSistema } from '../utils/telas-sistema.util';

const FERRAMENTAS: { formato: Formato; icone: string; rotulo: string }[] = [
  { formato: 'negrito', icone: 'format_bold', rotulo: 'Negrito' },
  { formato: 'italico', icone: 'format_italic', rotulo: 'Itálico' },
  { formato: 'titulo', icone: 'title', rotulo: 'Título' },
  { formato: 'lista', icone: 'format_list_bulleted', rotulo: 'Lista' },
  { formato: 'numerada', icone: 'format_list_numbered', rotulo: 'Lista numerada' },
  { formato: 'codigo', icone: 'code', rotulo: 'Código' },
];

/**
 * Lógica do formulário de chamado, usada pelo diálogo "Reportar" e pela página da Central de Suporte.
 * Contexto técnico, tela e payload já chegam preenchidos.
 */
@Directive({ host: { '(paste)': 'colar($event)' } })
export abstract class ReportarFormulario {
  readonly reportar = inject(ReportarService);
  protected readonly api = inject(ChamadoApiService);
  protected readonly toast = inject(ToastService);
  private readonly editor = viewChild<ElementRef<HTMLTextAreaElement>>('editor');

  readonly r = this.reportar.rascunho;
  readonly tipos = TIPOS;
  readonly ambientes = AMBIENTES;
  readonly ferramentas = FERRAMENTAS;
  readonly podeCapturar = podeCapturarTela();
  readonly maxArquivos = MAX_ARQUIVOS;
  readonly ehVideo = ehVideo;
  readonly tamanho = tamanhoLegivel;
  readonly situacao = (s: ChamadoSimilar) => rotuloDe(SITUACOES, s.status);

  private readonly telas = telasDoSistema();
  readonly grupos = [...new Set(this.telas.map((t) => t.grupo))].map((nome) => ({
    nome,
    telas: this.telas.filter((t) => t.grupo === nome),
  }));

  readonly previa = signal(false);
  readonly tratando = signal(false);
  readonly enviando = signal(false);
  readonly progresso = signal('');
  readonly erro = signal('');
  readonly similares = signal<ChamadoSimilar[]>([]);
  /** Mensagem da API quando já existe um chamado aberto igual. */
  readonly duplicado = signal('');
  readonly registrarDuplicado = signal(false);
  /** Preenchido quando o chamado foi gravado e falta enviar arquivo. */
  readonly criadoId = signal<number | null>(null);
  /** Contato do cadastro; undefined durante a consulta, null se ela falhar. */
  readonly contato = signal<ChamadoContato | null | undefined>(undefined);
  private readonly enviados = new Set<string>();

  readonly html = computed(() => markdownParaHtml(this.r()?.descricao ?? ''));
  readonly payload = computed(() => {
    const r = this.r();
    if (!r || r.origemPayload === 'nenhum') return '';
    if (r.origemPayload === 'manual') return r.payloadManual;
    const c = r.chamadas.find((x) => x.id === r.origemPayload);
    if (!c) return '';
    return JSON.stringify(
      {
        chamada: `${c.metodo} ${c.url}`,
        status: c.status,
        duracaoMs: c.duracaoMs,
        traceId: c.traceId,
        requisicao: lerJson(c.requisicao),
        resposta: lerJson(c.resposta),
      },
      null,
      2,
    );
  });

  constructor() {
    this.api
      .contato()
      .pipe(
        // Sem resposta, os campos ficam abertos e a API confere no envio.
        catchError(() => of(null)),
        takeUntilDestroyed(),
      )
      .subscribe((c) => this.contato.set(c));

    toObservable(this.r)
      .pipe(
        map((r) => JSON.stringify([r?.titulo.trim() ?? '', r?.telaRota ?? ''])),
        distinctUntilChanged(),
        debounceTime(600),
        switchMap((chave) => {
          const [titulo, tela] = JSON.parse(chave) as [string, string];
          if (titulo.length < 5) return of([]);
          // Só um aviso: se a consulta falhar, a API ainda barra o igual no envio.
          return this.api.similares(titulo, tela).pipe(catchError(() => of([])));
        }),
        takeUntilDestroyed(),
      )
      .subscribe((lista) => this.similares.set(lista));
  }

  /** Texto inicial da descrição para cada tipo. */
  protected modelo(tipo: TipoChamado): string {
    return modeloDe(tipo);
  }

  /** Chamado gravado, com todos os arquivos. */
  protected aoRegistrar(_id: number): void {}

  mudarTipo(tipo: TipoChamado): void {
    const r = this.r();
    if (!r) return;
    const intocada = !r.descricao.trim() || r.descricao === this.modelo(r.tipo);
    this.identidadeMudou();
    this.reportar.alterar({ tipo, ...(intocada ? { descricao: this.modelo(tipo) } : {}) });
  }

  /** Tipo, ambiente, tela ou título diferentes: o aviso de "igual" não vale mais. */
  identidadeMudou(): void {
    this.duplicado.set('');
    this.registrarDuplicado.set(false);
  }

  formatar(formato: Formato): void {
    const campo = this.editor()?.nativeElement;
    const r = this.r();
    if (!campo || !r) return;
    const novo = formatar(r.descricao, campo.selectionStart, campo.selectionEnd, formato);
    this.reportar.alterar({ descricao: novo.texto });
    // Depois que o Angular escrever o valor novo no campo.
    setTimeout(() => {
      campo.focus();
      campo.setSelectionRange(novo.inicio, novo.fim);
    });
  }

  colar(evento: ClipboardEvent): void {
    const arquivos = [...(evento.clipboardData?.files ?? [])];
    if (!arquivos.length) return;
    evento.preventDefault();
    void this.anexar(arquivos);
  }

  escolher(evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const arquivos = [...(campo.files ?? [])];
    campo.value = '';
    void this.anexar(arquivos);
  }

  async anexar(arquivos: File[]): Promise<void> {
    if (this.tratando() || this.enviando()) return;
    this.tratando.set(true);
    try {
      for (const arquivo of arquivos) {
        if ((this.r()?.arquivos.length ?? 0) >= MAX_ARQUIVOS) {
          this.toast.warning(`Cada chamado aceita até ${MAX_ARQUIVOS} arquivos.`);
          break;
        }
        try {
          this.reportar.adicionar(await prepararArquivo(arquivo));
        } catch (e) {
          this.toast.error(e instanceof Error ? e.message : 'Não foi possível anexar o arquivo.');
        }
      }
    } finally {
      this.tratando.set(false);
    }
  }

  /** Pergunta antes de perder o que foi escrito e ainda não foi registrado. */
  protected podeDescartar(): boolean {
    const r = this.r();
    if (this.enviando()) return false;
    const mexeu =
      !!r && (r.arquivos.length > 0 || r.descricao.trim() !== this.modelo(r.tipo).trim());
    return !mexeu || this.criadoId() !== null || confirm('Descartar o que você escreveu e anexou?');
  }

  cancelar(): void {
    if (this.podeDescartar()) this.reportar.concluir();
  }

  /** Título e descrição preenchidos; se não, mostra o que falta. */
  protected relatoValido(): boolean {
    const r = this.r();
    const descricao = r?.descricao.trim();
    if ((r?.titulo.trim().length ?? 0) < 5)
      this.erro.set('Informe um título com pelo menos 5 letras.');
    else if (!descricao || descricao === this.modelo(r!.tipo).trim())
      this.erro.set('Conte o que aconteceu ou o que você precisa na descrição.');
    else this.erro.set('');
    return !this.erro();
  }

  async enviar(): Promise<void> {
    const r = this.r();
    // Primeira linha contra duplo clique; a ChaveEnvio garante o resto na API.
    if (!r || this.enviando() || this.tratando()) return;
    if (!this.relatoValido()) return;
    // Já registrado e só faltando arquivo: o contato não vai de novo.
    if (this.criadoId() === null) {
      this.erro.set(erroContato(this.contato() ?? null, r.contatoEmail, r.contatoCelular));
      if (this.erro()) return;
    }

    this.enviando.set(true);
    try {
      let id = this.criadoId();
      let aceitaAnexos = true;
      if (id === null) {
        this.progresso.set('Registrando...');
        const criado = await firstValueFrom(this.api.criar(this.montar()));
        id = criado.id;
        aceitaAnexos = criado.aceitaAnexos;
        this.criadoId.set(id);
        this.reportar.registrado$.next(id);
      }
      if (r.arquivos.length && !aceitaAnexos) {
        this.toast.warning(
          'Este ambiente não guarda fotos e vídeos: o chamado foi registrado sem os anexos.',
        );
      } else if (!(await this.enviarArquivos(id, r.arquivos))) {
        this.erro.set(
          `O chamado #${id} foi registrado, mas faltou arquivo. Tente enviar de novo ou feche.`,
        );
        return;
      }
      this.toast.success(`Chamado #${id} registrado.`);
      this.reportar.concluir();
      this.aoRegistrar(id);
    } catch (e) {
      const falha = e as ApiError;
      if (falha.status === 409) this.duplicado.set(falha.message);
      else this.erro.set(falha.message || 'Não foi possível registrar. Tente de novo.');
    } finally {
      this.enviando.set(false);
      this.progresso.set('');
    }
  }

  private async enviarArquivos(id: number, arquivos: ArquivoMidia[]): Promise<boolean> {
    let tudo = true;
    for (const [i, a] of arquivos.entries()) {
      if (this.enviados.has(a.id)) continue;
      this.progresso.set(`Enviando arquivo ${i + 1} de ${arquivos.length}...`);
      try {
        const { anexoId, uploadUrl } = await firstValueFrom(
          this.api.iniciarAnexo(id, {
            nome: a.nome,
            contentType: a.contentType,
            tamanhoBytes: a.blob.size,
            hashSha256: a.hash,
          }),
        );
        if (uploadUrl) {
          // fetch, e não HttpClient: o token do usuário não pode ir para o armazenamento.
          const resposta = await fetch(uploadUrl, {
            method: 'PUT',
            body: a.blob,
            headers: { 'Content-Type': a.contentType },
          });
          if (!resposta.ok) throw new Error(`Armazenamento respondeu ${resposta.status}.`);
          await firstValueFrom(this.api.confirmarAnexo(id, anexoId));
        }
        this.enviados.add(a.id);
      } catch {
        tudo = false;
      }
    }
    return tudo;
  }

  private montar(): ChamadoCriar {
    const r = this.r()!;
    const tela = this.telas.find((t) => t.rota === r.telaRota);
    const build = document
      .querySelector<HTMLScriptElement>('script[src*="main"]')
      ?.src.split('/')
      .pop();
    return {
      chaveEnvio: r.chaveEnvio,
      tipo: r.tipo,
      ambiente: r.ambiente,
      titulo: r.titulo.trim(),
      descricao: r.descricao.trim(),
      telaNome: tela?.nome ?? 'Geral',
      telaRota: r.telaRota,
      impedeUso: r.impedeUso,
      contexto: {
        navegador: navigator.userAgent,
        resolucao: `${innerWidth}x${innerHeight} (tela ${screen.width}x${screen.height})`,
        versao: build ?? '',
        url: r.url,
        falhas: r.chamadas
          .filter((c) => c.status === 0 || c.status >= 400)
          .slice(0, 10)
          .map(({ metodo, url, status, traceId, quando }) => ({
            metodo,
            url,
            status,
            traceId,
            quando,
          })),
      },
      payload: this.payload().trim() || null,
      registrarDuplicado: this.registrarDuplicado(),
      contatoEmail: (!this.contato()?.email && r.contatoEmail.trim()) || null,
      contatoCelular: (!this.contato()?.celular && r.contatoCelular.replace(/\D/g, '')) || null,
    };
  }
}

function lerJson(texto: string | null): unknown {
  if (!texto) return null;
  try {
    return JSON.parse(texto);
  } catch {
    return texto;
  }
}
