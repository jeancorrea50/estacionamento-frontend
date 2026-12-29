import { ChangeDetectionStrategy, Component, OnDestroy, inject } from '@angular/core';

import { ReportarService } from '../services/reportar.service';

/** Aviso fixo enquanto a tela é gravada, com o botão de parar. */
@Component({
  selector: 'app-gravacao-barra',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (reportar.gravando()) {
      <div class="gb" role="status">
        <span class="gb__ponto" aria-hidden="true"></span>
        Gravando a tela · restam {{ reportar.restante() }} s
        <button type="button" (click)="reportar.parar()">Parar e anexar</button>
      </div>
    }
  `,
  styles: `
    .gb {
      position: fixed;
      bottom: 80px;
      left: 50%;
      z-index: 1200;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px 8px 8px 16px;
      border: 1px solid var(--border);
      border-radius: 12px;
      background: var(--surface);
      color: var(--text);
      font-size: 14px;
      transform: translateX(-50%);
      box-shadow: 0 8px 24px rgb(0 0 0 / 0.25);
    }
    .gb__ponto {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: var(--danger);
    }
    button {
      height: 36px;
      padding: 0 14px;
      border: 0;
      border-radius: 8px;
      background: #b91c1c;
      color: #fff;
      font: inherit;
      cursor: pointer;
    }
  `,
})
export class GravacaoBarraComponent implements OnDestroy {
  readonly reportar = inject(ReportarService);

  ngOnDestroy(): void {
    this.reportar.descartar();
  }
}
