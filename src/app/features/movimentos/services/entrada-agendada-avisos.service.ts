import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { Observable, catchError, concatMap, last, map, of, range, switchMap, takeWhile } from 'rxjs';

import { ToastService } from '../../../core/api/services/toast.service';
import { SessionAccessService } from '../../../core/services/session-access.service';
import { mensagemErroApi } from '../../../shared/utils/mensagem-erro-api';
import { JANELAS_ROUTE } from '../../agendamento/agendamento-rotas';
import { abrirConfirmacaoCadastro } from '../../cadastro/components/cadastro-confirm-dialog/cadastro-confirm-dialog.component';
import { EntradaSaidaService } from '../entrada-saida/entrada-saida.service';

/** Mostra ao operador, um a um, o que acontece ao dar entrada em um veículo agendado fora do horário. */
@Injectable({ providedIn: 'root' })
export class EntradaAgendadaAvisosService {
  private readonly api = inject(EntradaSaidaService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly acesso = inject(SessionAccessService);

  /**
   * Emite `true` só quando a entrada pode seguir: está no horário ou todos os avisos foram confirmados.
   * @param noHorario pergunta feita quando não há avisos; sem ela, segue direto.
   */
  confirmar(agendamentoId: number, noHorario?: string): Observable<boolean> {
    return this.api.previaEntradaAgendada(agendamentoId).pipe(
      switchMap((previa) => {
        if (previa.impedimento) return this.mostrarImpedimento(previa.impedimento);
        const avisos = previa.avisos.length ? previa.avisos : noHorario ? [noHorario] : [];
        return avisos.length ? this.mostrarAvisos(avisos, previa.resumo) : of(true);
      }),
      catchError((err: unknown) => {
        this.toast.error(mensagemErroApi(err, 'Não foi possível verificar o agendamento.'));
        return of(false);
      })
    );
  }

  private mostrarAvisos(avisos: string[], resumo?: string | null): Observable<boolean> {
    return range(0, avisos.length).pipe(
      concatMap((i) =>
        abrirConfirmacaoCadastro(this.dialog, {
          titulo: [resumo, avisos.length > 1 ? `aviso ${i + 1} de ${avisos.length}` : 'confirmar entrada'].filter(Boolean).join(': '),
          mensagem: avisos[i],
          confirmLabel: i === avisos.length - 1 ? 'Dar entrada' : 'Entendi, continuar',
          confirmColor: 'primary',
        })
      ),
      // Cancelou um aviso: não mostra os próximos.
      takeWhile(Boolean, true),
      last()
    );
  }

  private mostrarImpedimento(mensagem: string): Observable<boolean> {
    const podeMudar = this.acesso.canAccessRoute(JANELAS_ROUTE);
    return abrirConfirmacaoCadastro(this.dialog, {
      titulo: 'Entrada não liberada',
      mensagem,
      cancelLabel: 'Fechar',
      confirmLabel: podeMudar ? 'Mudar a janela' : 'Entendi',
      confirmColor: 'primary',
    }).pipe(
      map((ok) => {
        if (ok && podeMudar) void this.router.navigateByUrl(JANELAS_ROUTE);
        return false;
      })
    );
  }
}
