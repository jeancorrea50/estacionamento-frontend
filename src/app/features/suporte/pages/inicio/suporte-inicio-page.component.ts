import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';

import { ChamadoApiService } from '../../../backlog/services/chamado-api.service';
import { ListaChamadosComponent } from '../../components/lista-chamados.component';
import { SUPORTE_CHAMADOS_ROUTE, SUPORTE_NOVO_ROUTE } from '../../suporte-rotas';
import { ASSUNTOS } from '../../utils/situacao-cliente.util';

@Component({
  selector: 'app-suporte-inicio-page',
  standalone: true,
  imports: [RouterLink, ListaChamadosComponent],
  template: `
    <h1>Como podemos ajudar?</h1>
    <p class="sp-muted">Escolha um assunto. Leva cerca de um minuto.</p>

    <ul class="si__assuntos">
      @for (a of assuntos; track a.chave) {
        <li>
          <a [routerLink]="novo" [queryParams]="{ tipo: a.chave }">
            <span class="material-symbols-outlined" aria-hidden="true">{{ a.icone }}</span>
            <strong>{{ a.titulo }}</strong>
            <span>{{ a.texto }}</span>
          </a>
        </li>
      }
    </ul>

    <section aria-labelledby="siRecentes">
      <div class="sp-topo">
        <h2 id="siRecentes">Seus últimos chamados</h2>
        @if ((meus()?.length ?? 0) > limite) {
          <a class="sp-link" [routerLink]="chamados">Ver todos</a>
        }
      </div>
      @if (meus(); as lista) {
        @if (lista.length) {
          <app-lista-chamados [itens]="lista.slice(0, limite)" />
        } @else {
          <p class="sp-muted">
            Você ainda não abriu nenhum chamado. Quando abrir, acompanhe tudo por aqui.
          </p>
        }
      } @else if (meus() === null) {
        <p class="sp-muted" role="alert">
          Não foi possível carregar seus chamados. Atualize a página para tentar de novo.
        </p>
      } @else {
        <p class="sp-muted" role="status">Carregando...</p>
      }
    </section>
  `,
  styleUrl: './suporte-inicio-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SuporteInicioPageComponent {
  readonly assuntos = ASSUNTOS;
  readonly novo = SUPORTE_NOVO_ROUTE;
  readonly chamados = SUPORTE_CHAMADOS_ROUTE;
  readonly limite = 5;
  /** undefined = carregando; null = falhou. */
  readonly meus = toSignal(
    inject(ChamadoApiService)
      .meus()
      .pipe(catchError(() => of(null))),
  );
}
