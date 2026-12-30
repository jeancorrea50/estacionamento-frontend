import { CampoBuscaComponent } from '../campo-busca/campo-busca.component';
import { BarraAcaoComponent } from './barra-acao.component';
import { BarraFiltrosComponent } from './barra-filtros.component';
import { FiltroComponent } from './filtro.component';
import { RotuloOpcaoPipe } from './rotulo-opcao.pipe';
import { RotuloPeriodoPipe } from './rotulo-periodo.pipe';

export { BarraAcaoComponent, BarraFiltrosComponent, FiltroComponent, RotuloOpcaoPipe, RotuloPeriodoPipe };

/** Tudo que uma tela precisa para usar o padrão de busca e filtros. */
export const BARRA_FILTROS = [
  CampoBuscaComponent,
  BarraFiltrosComponent,
  FiltroComponent,
  BarraAcaoComponent,
  RotuloOpcaoPipe,
  RotuloPeriodoPipe,
] as const;
