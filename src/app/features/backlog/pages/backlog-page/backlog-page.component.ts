import { CdkDrag, CdkDragDrop, CdkDropList, CdkDropListGroup } from '@angular/cdk/drag-drop';
import { CdkScrollable } from '@angular/cdk/scrolling';
import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, catchError, debounceTime, firstValueFrom, map, of, switchMap, tap } from 'rxjs';

import { SessionAccessService } from '../../../../core/services/session-access.service';
import { BACKLOG_RELATORIO_ROUTE } from '../../backlog-rotas';
import { ChamadoDialogComponent } from '../../components/chamado-dialog/chamado-dialog.component';
import {
  AMBIENTES,
  PRIORIDADES,
  PrioridadeChamado,
  SITUACOES,
  StatusChamado,
  TIPOS,
  rotuloDe,
  type ChamadoCard,
  type ChamadoFiltro,
  type ChamadoQuadro,
} from '../../models/chamado.models';
import { ChamadoApiService } from '../../services/chamado-api.service';
import { ReportarService } from '../../services/reportar.service';
import { contatoTexto } from '../../utils/contato.util';
import { telasDoSistema } from '../../utils/telas-sistema.util';
import { duracao } from '../../utils/tempo.util';
import { CampoBuscaComponent } from '../../../../shared/ui/campo-busca/campo-busca.component';

const FILTRO_VAZIO: ChamadoFiltro = {
  tipo: null,
  ambiente: null,
  prioridade: null,
  telaRota: '',
  texto: '',
  somenteMeus: false,
};

/** Quadro do backlog. Quem não gerencia vê e comenta; quem gerencia arrasta os cards. */
@Component({
  selector: 'app-backlog-page',
  standalone: true,
  imports: [CampoBuscaComponent, 
    CdkDrag,
    CdkDropList,
    CdkDropListGroup,
    CdkScrollable,
    DatePipe,
    FormsModule,
    RouterLink,
  ],
  templateUrl: './backlog-page.component.html',
  styleUrl: './backlog-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BacklogPageComponent {
  private readonly api = inject(ChamadoApiService);
  private readonly dialog = inject(MatDialog);
  private readonly rota = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  readonly reportar = inject(ReportarService);
  readonly rotaRelatorio = BACKLOG_RELATORIO_ROUTE;
  readonly podeVerRelatorio = inject(SessionAccessService).canAccessRoute(BACKLOG_RELATORIO_ROUTE);

  readonly tipos = TIPOS;
  readonly ambientes = AMBIENTES;
  readonly prioridades = PRIORIDADES;
  readonly telas = telasDoSistema();
  readonly duracao = duracao;
  readonly Critica = PrioridadeChamado.Critica;
  readonly rotuloPrioridade = (c: ChamadoCard) => rotuloDe(PRIORIDADES, c.prioridade);
  readonly rotuloAmbiente = (c: ChamadoCard) => rotuloDe(AMBIENTES, c.ambiente);
  readonly contato = (c: ChamadoCard) =>
    contatoTexto(c.contatoEmail, c.contatoCelular) || 'Contato não informado';
  readonly extras = (c: ChamadoCard) =>
    [
      c.responsavel,
      c.qtdAnexos && `${c.qtdAnexos} ${c.qtdAnexos === 1 ? 'anexo' : 'anexos'}`,
      c.qtdDuplicados && `${c.qtdDuplicados} ${c.qtdDuplicados === 1 ? 'repetição' : 'repetições'}`,
      c.duplicadoDeId && `repetição do #${c.duplicadoDeId}`,
    ]
      .filter(Boolean)
      .join(' · ');
  readonly tipoDe = (c: ChamadoCard) => TIPOS.find((t) => t.valor === c.tipo) ?? TIPOS[0];

  filtro: ChamadoFiltro = { ...FILTRO_VAZIO };
  readonly quadro = signal<ChamadoQuadro | null>(null);
  readonly carregando = signal(true);
  readonly falhou = signal(false);
  readonly movendo = signal<number | null>(null);
  readonly atrasados = computed(() => this.quadro()?.itens.filter((i) => i.atrasado).length ?? 0);
  readonly colunas = computed(() =>
    SITUACOES.map((s) => ({
      ...s,
      itens: this.quadro()?.itens.filter((i) => i.status === s.valor) ?? [],
    })),
  );
  /** Recusar pede motivo: só pelo detalhe do chamado. */
  readonly aceita = (_: CdkDrag, lista: CdkDropList<StatusChamado>) =>
    lista.data !== StatusChamado.Recusado;

  private readonly recarga = new Subject<void>();
  private aberto: number | null = null;

  constructor() {
    this.recarga
      .pipe(
        debounceTime(250),
        tap(() => this.carregando.set(true)),
        // switchMap: resposta de filtro antigo não sobrescreve a do novo.
        switchMap(() => this.api.listar(this.filtro).pipe(catchError(() => of(null)))),
        takeUntilDestroyed(),
      )
      .subscribe((q) => {
        if (q) this.quadro.set(q);
        this.falhou.set(!q);
        this.carregando.set(false);
      });
    this.recarregar();
    // Registrou pelo botão Reportar com o quadro aberto: o card novo já aparece.
    this.reportar.registrado$.pipe(takeUntilDestroyed()).subscribe(() => this.recarregar());

    // Link da notificação: /app/backlog?chamado=123
    this.rota.queryParamMap
      .pipe(
        map((p) => Number(p.get('chamado'))),
        takeUntilDestroyed(),
      )
      .subscribe((id) => {
        if (Number.isInteger(id) && id > 0) this.mostrar(id);
      });
  }

  recarregar(): void {
    this.recarga.next();
  }

  limpar(): void {
    this.filtro = { ...FILTRO_VAZIO };
    this.recarregar();
  }

  abrir(id: number): void {
    void this.router.navigate([], { relativeTo: this.rota, queryParams: { chamado: id } });
  }

  async soltar(evento: CdkDragDrop<StatusChamado, StatusChamado, ChamadoCard>): Promise<void> {
    const card = evento.item.data;
    const destino = evento.container.data;
    if (card.status === destino || this.movendo() !== null) return;

    // Mostra já na coluna nova; a recarga traz a versão atual ou desfaz se a API recusar.
    this.quadro.update((q) =>
      q
        ? { ...q, itens: q.itens.map((i) => (i.id === card.id ? { ...i, status: destino } : i)) }
        : q,
    );
    this.movendo.set(card.id);
    try {
      await firstValueFrom(this.api.mover(card.id, destino, card.versao));
    } catch {
      this.quadro.update((q) =>
        q ? { ...q, itens: q.itens.map((i) => (i.id === card.id ? card : i)) } : q,
      );
    } finally {
      this.movendo.set(null);
      this.recarregar();
    }
  }

  private mostrar(id: number): void {
    if (this.aberto === id) return;
    this.aberto = id;
    this.dialog
      .open<ChamadoDialogComponent, number, boolean>(ChamadoDialogComponent, {
        data: id,
        panelClass: 'gts-dialog-form',
        // O padrão global do app não traz o role; sem ele o leitor de tela não anuncia o diálogo.
        role: 'dialog',
        ariaModal: true,
        ariaLabelledBy: 'chamadoTitulo',
        width: 'min(1040px, calc(100vw - 32px))',
        maxWidth: '100vw',
        maxHeight: 'calc(100dvh - 32px)',
        autoFocus: 'dialog',
        restoreFocus: true,
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((mudou) => {
        this.aberto = null;
        void this.router.navigate([], { relativeTo: this.rota, queryParams: {} });
        if (mudou) this.recarregar();
      });
  }
}
