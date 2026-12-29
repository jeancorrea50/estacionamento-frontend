import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { CabecalhoPaginaComponent } from '../../../shared/ui/cabecalho-pagina/cabecalho-pagina.component';
import { injectCabecalhoRota } from '../../../shared/ui/cabecalho-pagina/cabecalho-rota';

@Component({
  selector: 'app-configuracoes-layout',
  standalone: true,
  imports: [RouterOutlet, CabecalhoPaginaComponent],
  templateUrl: './configuracoes-layout.component.html',
  styleUrls: ['./configuracoes-layout.component.scss'],
})
export class ConfiguracoesLayoutComponent {
  readonly cabecalho = injectCabecalhoRota();
}
