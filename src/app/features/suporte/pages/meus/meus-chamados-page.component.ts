import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { StatusChamado, type ChamadoCard } from '../../../backlog/models/chamado.models';
import { ChamadoApiService } from '../../../backlog/services/chamado-api.service';
import { ListaChamadosComponent } from '../../components/lista-chamados.component';
import { SUPORTE_NOVO_ROUTE } from '../../suporte-rotas';
import { CampoBuscaComponent } from '../../../../shared/ui/campo-busca/campo-busca.component';

type Aba = 'abertos' | 'encerrados' | 'todos';

@Component({
  selector: 'app-meus-chamados-page',
  standalone: true,
  imports: [CampoBuscaComponent, RouterLink, ListaChamadosComponent],
  templateUrl: './meus-chamados-page.component.html',
  styleUrl: './meus-chamados-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeusChamadosPageComponent {
  private readonly api = inject(ChamadoApiService);
  readonly novo = SUPORTE_NOVO_ROUTE;

  readonly itens = signal<ChamadoCard[] | null>(null);
  readonly falhou = signal(false);
  readonly aba = signal<Aba>('abertos');
  readonly texto = signal('');

  readonly abas = computed(() => {
    const todos = this.itens() ?? [];
    const abertos = todos.filter((c) => c.status < StatusChamado.Concluido).length;
    return [
      { valor: 'abertos' as Aba, rotulo: 'Em aberto', total: abertos },
      { valor: 'encerrados' as Aba, rotulo: 'Encerrados', total: todos.length - abertos },
      { valor: 'todos' as Aba, rotulo: 'Todos', total: todos.length },
    ];
  });
  readonly visiveis = computed(() => {
    const busca = normalizar(this.texto()).replace(/^#/, '');
    const aba = this.aba();
    return (this.itens() ?? []).filter(
      (c) =>
        (aba === 'todos' || c.status < StatusChamado.Concluido === (aba === 'abertos')) &&
        (!busca || normalizar(`${c.id} ${c.titulo} ${c.telaNome ?? ''}`).includes(busca)),
    );
  });

  constructor() {
    void this.carregar();
  }

  async carregar(): Promise<void> {
    this.falhou.set(false);
    try {
      this.itens.set(await firstValueFrom(this.api.meus()));
    } catch {
      this.falhou.set(true);
    }
  }
}

const normalizar = (t: string): string =>
  t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
