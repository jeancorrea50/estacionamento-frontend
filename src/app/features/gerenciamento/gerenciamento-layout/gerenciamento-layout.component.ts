import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { CabecalhoPaginaComponent } from '../../../shared/ui/cabecalho-pagina/cabecalho-pagina.component';
import { injectCabecalhoRota } from '../../../shared/ui/cabecalho-pagina/cabecalho-rota';

@Component({
  selector: 'app-gerenciamento-layout',
  standalone: true,
  imports: [RouterOutlet, CabecalhoPaginaComponent],
  templateUrl: './gerenciamento-layout.component.html',
  styleUrls: ['./gerenciamento-layout.component.scss'],
})
export class GerenciamentoLayoutComponent {
  readonly cabecalho = injectCabecalhoRota();
}
