import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, forkJoin, map, of, switchMap, tap, timer } from 'rxjs';

import {
  STATUS_TRANSFERENCIA_LABEL,
  type AuditoriaEvento,
  type TransferenciaBancoDados,
} from '../../../models/banco-dados-conexao.models';
import { BancoDadosConexaoService } from '../../../services/banco-dados-conexao.service';

type Filtro = 'tudo' | 'transferencias' | 'auditoria';

interface ItemAtividade {
  chave: string;
  tipo: 'transferencia' | 'auditoria';
  data: string;
  titulo: string;
  detalhe: string;
  usuario?: string | null;
  badge: string;
  badgeClasse: string;
  extra?: string | null;
}

const ATUALIZAR_A_CADA_MS = 15_000;

/**
 * Aba "Atividade": transferências de banco (fila do workers) e auditoria das ações da tela.
 * Enquanto houver transferência pendente/em andamento, atualiza sozinha a cada 15 s.
 */
@Component({
  selector: 'app-bd-atividade',
  standalone: true,
  imports: [DatePipe],
  templateUrl: './bd-atividade.component.html',
  styleUrls: ['./bd-abas.scss', './bd-atividade.component.scss'],
})
export class BdAtividadeComponent {
  private readonly api = inject(BancoDadosConexaoService);

  readonly carregando = signal(true);
  readonly erro = signal<string | null>(null);
  readonly transferencias = signal<TransferenciaBancoDados[]>([]);
  readonly auditoria = signal<AuditoriaEvento[]>([]);
  readonly filtro = signal<Filtro>('tudo');
  readonly atualizadoEm = signal<Date | null>(null);

  private readonly recarregar$ = new Subject<void>();

  readonly emAndamento = computed(
    () => this.transferencias().filter((t) => t.status === 1 || t.status === 2).length
  );

  readonly itens = computed<ItemAtividade[]>(() => {
    const f = this.filtro();
    const lista: ItemAtividade[] = [];
    if (f !== 'auditoria') {
      for (const t of this.transferencias()) {
        lista.push({
          chave: `t${t.id}`,
          tipo: 'transferencia',
          data: t.dataFim || t.dataInicio || t.dataCriacao,
          titulo: `Transferência de ${t.nomeBancoAnterior}`,
          detalhe: `${t.hostAnterior}:${t.portaAnterior} → ${t.hostFuturo}:${t.portaFuturo} / ${t.nomeBancoFuturo}`,
          badge: STATUS_TRANSFERENCIA_LABEL[t.status] || String(t.status),
          badgeClasse: t.status === 3 ? 'ok' : t.status === 4 ? 'critico' : t.status === 5 ? 'neutro' : 'atencao',
          extra: t.mensagemErro || t.etapaAtual || null,
        });
      }
    }
    if (f !== 'transferencias') {
      for (const a of this.auditoria()) {
        lista.push({
          chave: `a${a.entidade}${a.id}`,
          tipo: 'auditoria',
          data: a.dataEvento,
          titulo: `${a.acao} · ${a.entidade === 'BancoDadosPainel' ? 'banco ' + a.entidadeId : 'conexão #' + a.entidadeId}`,
          detalhe: a.entidade,
          usuario: a.usuarioNome,
          badge: a.acao,
          badgeClasse: /exclu|restaur|limp/i.test(a.acao) ? 'critico' : /backup|migr/i.test(a.acao) ? 'info' : 'neutro',
          extra: a.detalheJson,
        });
      }
    }
    return lista.sort((x, y) => String(y.data).localeCompare(String(x.data)));
  });

  constructor() {
    this.recarregar$
      .pipe(
        tap(() => this.erro.set(null)),
        switchMap(() =>
          forkJoin({
            transferencias: this.api.listarTransferencias().pipe(catchError(() => of([] as TransferenciaBancoDados[]))),
            conexoes: this.api
              .listarAuditoria({ entidade: 'BancoDadosConexao', tamanho: 50 })
              .pipe(map((r) => r.itens), catchError(() => of([] as AuditoriaEvento[]))),
            painel: this.api
              .listarAuditoria({ entidade: 'BancoDadosPainel', tamanho: 50 })
              .pipe(map((r) => r.itens), catchError(() => of([] as AuditoriaEvento[]))),
          })
        ),
        takeUntilDestroyed()
      )
      .subscribe({
        next: (r) => {
          this.carregando.set(false);
          this.transferencias.set(r.transferencias);
          this.auditoria.set([...r.conexoes, ...r.painel]);
          this.atualizadoEm.set(new Date());
        },
        error: () => {
          this.carregando.set(false);
          this.erro.set('Não foi possível carregar a atividade.');
        },
      });

    // Atualização automática só enquanto houver transferência pendente/em andamento.
    timer(ATUALIZAR_A_CADA_MS, ATUALIZAR_A_CADA_MS)
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        if (this.emAndamento() > 0) this.recarregar$.next();
      });

    this.recarregar$.next();
  }

  recarregar(): void {
    this.carregando.set(true);
    this.recarregar$.next();
  }
}
