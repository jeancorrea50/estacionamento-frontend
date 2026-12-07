import { Injectable, inject, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';

import { SignalrDashboardService } from '../../services/signalr-dashboard.service';
import { PortariaAlertasStore } from '../../../features/movimentos/services/portaria-alertas.store';
import {
  PATIO_SWITCHER_CONFIG,
  PatioSwitcherData,
  PatioSwitcherDialog,
  PatioSwitcherResultado,
} from './patio-switcher/patio-switcher.dialog';

/**
 * Abre a escolha de pátio (Admin/Transportadora) e aplica os efeitos da troca:
 * limpa os alertas da portaria e reconecta o hub com o pátio novo.
 * Usado pela barra do topo, pela busca Ctrl+K e pelo guard das telas que precisam de pátio.
 */
@Injectable({ providedIn: 'root' })
export class PatioSessaoService {
  private readonly dialog = inject(MatDialog);
  private readonly hub = inject(SignalrDashboardService);
  private readonly alertas = inject(PortariaAlertasStore);

  /** Muda a cada troca (ou retirada) de pátio feita pelo diálogo. */
  readonly versao = signal(0);

  private emAndamento: Promise<PatioSwitcherResultado | undefined> | null = null;

  /** Abre o diálogo (um por vez) e devolve o que o usuário fez. */
  escolher(data: PatioSwitcherData = {}): Promise<PatioSwitcherResultado | undefined> {
    this.emAndamento ??= this.abrir(data).finally(() => (this.emAndamento = null));
    return this.emAndamento;
  }

  private async abrir(data: PatioSwitcherData): Promise<PatioSwitcherResultado | undefined> {
    const ref = this.dialog.open<PatioSwitcherDialog, PatioSwitcherData, PatioSwitcherResultado>(
      PatioSwitcherDialog,
      { ...PATIO_SWITCHER_CONFIG, data },
    );
    const r = await firstValueFrom(ref.afterClosed());

    if (r?.tipo === 'selecionado') {
      this.alertas.clear();
      // Hub + HTTP passam a usar o JWT do pátio novo (EmpresaId/CodExportacao).
      await this.hub.reconnectForSession().catch(() => undefined);
      this.versao.update((v) => v + 1);
    } else if (r?.tipo === 'sem-patio') {
      this.alertas.clear();
      this.hub.clearState();
      await this.hub.disconnect().catch(() => undefined);
      this.versao.update((v) => v + 1);
    }
    return r;
  }
}
