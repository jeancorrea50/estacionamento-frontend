import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import type { ChamadoCard } from '../../backlog/models/chamado.models';
import { SUPORTE_CHAMADOS_ROUTE } from '../suporte-rotas';
import { situacaoCliente } from '../utils/situacao-cliente.util';

@Component({
  selector: 'app-lista-chamados',
  standalone: true,
  imports: [DatePipe, RouterLink],
  template: `
    <ul>
      @for (c of itens(); track c.id) {
        @let s = situacao(c.status);
        <li>
          <a [routerLink]="[rota, c.id]">
            <span class="lc__texto">
              <strong>{{ c.titulo }}</strong>
              <small
                >#{{ c.id }} · {{ c.telaNome ?? 'Geral' }} · aberto em
                {{ c.dataCriacao | date: 'dd/MM/yyyy' }}</small
              >
            </span>
            <span class="sp-selo sp-selo--{{ s.tom }}">{{ s.rotulo }}</span>
            <span class="material-symbols-outlined" aria-hidden="true">chevron_right</span>
          </a>
        </li>
      }
    </ul>
  `,
  styleUrl: './lista-chamados.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ListaChamadosComponent {
  readonly itens = input.required<ChamadoCard[]>();
  readonly rota = SUPORTE_CHAMADOS_ROUTE;
  readonly situacao = situacaoCliente;
}
