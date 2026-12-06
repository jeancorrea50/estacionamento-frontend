import { DatePipe } from '@angular/common';
import { Component, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { EMPTY, Observable, catchError, finalize, map, of, switchMap, tap } from 'rxjs';

import { ToastService } from '../../../../../../core/api/services/toast.service';
import type { AcordoDocumento, AcordoPeriodo } from '../../../../models/acordo-documento.models';
import { AcordoDocumentoService } from '../../../../services/acordo-documento.service';
import { escolherPeriodoVigente, validarArquivoAcordo } from '../../../../services/acordo-documento.util';
import {
  ConfigCobrancaConfirmDialogComponent,
  type ConfigCobrancaConfirmDialogData,
} from '../../config-cobranca/dialogs/config-cobranca-confirm-dialog.component';
import { formatarPeriodoAcordo } from '../../config-cobranca/config-cobranca-acordo.util';

function hojeIso(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function nomeArquivoSeguro(texto: string): string {
  return (
    (texto || 'acordo')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase() || 'acordo'
  );
}

function baixarBlob(blob: Blob, nome: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.rel = 'noopener';
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * PDF do acordo para as partes assinarem e documentos já assinados (por período vigente do acordo).
 * A API valida tipo/tamanho e impede o mesmo arquivo duas vezes; aqui só se evita o envio duplo.
 */
@Component({
  selector: 'app-acordo-documentos',
  standalone: true,
  imports: [DatePipe, MatDialogModule],
  templateUrl: './acordo-documentos.component.html',
  styleUrls: ['./acordo-documentos.component.scss'],
})
export class AcordoDocumentosComponent {
  private readonly api = inject(AcordoDocumentoService);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(MatDialog);

  /** Id da configuração de cobrança (modalidade Acordo) selecionada. */
  readonly configuracaoId = input.required<number>();
  readonly transportadoraNome = input<string>('');
  readonly podeAlterar = input<boolean>(false);

  private readonly arquivoInput = viewChild<ElementRef<HTMLInputElement>>('arquivoInput');

  readonly carregando = signal(false);
  readonly erro = signal<string | null>(null);
  readonly periodo = signal<AcordoPeriodo | null>(null);
  readonly documentos = signal<AcordoDocumento[]>([]);
  readonly gerandoPdf = signal(false);
  readonly enviando = signal(false);
  readonly baixandoId = signal<number | null>(null);
  readonly removendoId = signal<number | null>(null);

  constructor() {
    toObservable(this.configuracaoId)
      .pipe(
        tap(() => {
          this.carregando.set(true);
          this.erro.set(null);
          this.periodo.set(null);
          this.documentos.set([]);
        }),
        switchMap((id) => this.carregar$(id)),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  periodoLabel(p: AcordoPeriodo): string {
    return formatarPeriodoAcordo(p.dataInicio, p.dataFim);
  }

  tamanhoLabel(bytes: number): string {
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  recarregar(): void {
    this.carregando.set(true);
    this.erro.set(null);
    this.carregar$(this.configuracaoId()).subscribe();
  }

  gerarPdf(): void {
    const p = this.periodo();
    if (!p || this.gerandoPdf()) return;
    this.gerandoPdf.set(true);
    this.api
      .gerarPdf(p.id)
      .pipe(finalize(() => this.gerandoPdf.set(false)))
      .subscribe({
        next: (blob) =>
          baixarBlob(blob, `acordo-${nomeArquivoSeguro(this.transportadoraNome())}-${p.dataInicio}.pdf`),
        error: () => this.toast.error('Não foi possível gerar o PDF do acordo.'),
      });
  }

  escolherArquivo(): void {
    if (this.enviando() || !this.podeAlterar()) return;
    this.arquivoInput()?.nativeElement.click();
  }

  onArquivo(event: Event): void {
    const el = event.target as HTMLInputElement;
    const arquivo = el.files?.[0];
    el.value = ''; // permite escolher o mesmo arquivo de novo depois de um erro
    const p = this.periodo();
    if (!arquivo || !p || this.enviando()) return;

    const invalido = validarArquivoAcordo(arquivo);
    if (invalido) {
      this.toast.error(invalido);
      return;
    }

    this.enviando.set(true);
    this.api
      .anexar(p.id, arquivo)
      .pipe(finalize(() => this.enviando.set(false)))
      .subscribe({
        next: () => {
          this.toast.success('Acordo assinado anexado.');
          this.recarregar();
        },
        error: (err: { message?: string }) =>
          this.toast.error(err?.message || 'Não foi possível anexar o documento.'),
      });
  }

  baixar(doc: AcordoDocumento): void {
    const p = this.periodo();
    if (!p || this.baixandoId() === doc.id) return;
    this.baixandoId.set(doc.id);
    this.api
      .baixar(p.id, doc.id)
      .pipe(finalize(() => this.baixandoId.set(null)))
      .subscribe({
        next: (blob) => baixarBlob(blob, doc.nomeArquivo),
        error: () => this.toast.error('Não foi possível baixar o documento.'),
      });
  }

  remover(doc: AcordoDocumento): void {
    const p = this.periodo();
    if (!p || !this.podeAlterar() || this.removendoId() !== null) return;

    this.dialog
      .open(ConfigCobrancaConfirmDialogComponent, {
        width: '420px',
        maxWidth: '96vw',
        panelClass: 'cfg-form-dialog-panel',
        data: {
          titulo: 'Remover documento?',
          mensagem: `"${doc.nomeArquivo}" sai da lista do acordo. O arquivo continua guardado no sistema.`,
        } satisfies ConfigCobrancaConfirmDialogData,
      })
      .afterClosed()
      .subscribe((ok) => {
        if (!ok) return;
        this.removendoId.set(doc.id);
        this.api
          .remover(p.id, doc.id)
          .pipe(finalize(() => this.removendoId.set(null)))
          .subscribe({
            next: () => {
              this.toast.success('Documento removido.');
              this.documentos.update((lista) => lista.filter((d) => d.id !== doc.id));
            },
            error: (err: { message?: string }) =>
              this.toast.error(err?.message || 'Não foi possível remover o documento.'),
          });
      });
  }

  private carregar$(configuracaoId: number): Observable<unknown> {
    if (!(configuracaoId > 0)) {
      this.carregando.set(false);
      return EMPTY;
    }

    return this.api.listarPeriodos(configuracaoId).pipe(
      map((periodos) => escolherPeriodoVigente(periodos, hojeIso())),
      switchMap((periodo) => {
        this.periodo.set(periodo);
        return periodo ? this.api.listar(periodo.id) : of([] as AcordoDocumento[]);
      }),
      tap((docs) => this.documentos.set(docs)),
      catchError(() => {
        this.erro.set('Não foi possível carregar os documentos do acordo.');
        return EMPTY;
      }),
      finalize(() => this.carregando.set(false)),
    );
  }
}
