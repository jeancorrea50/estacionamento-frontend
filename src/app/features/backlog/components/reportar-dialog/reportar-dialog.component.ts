import { ChangeDetectionStrategy, Component } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { ContatoCamposComponent } from '../contato-campos.component';
import { ReportarFormulario } from '../reportar-formulario';

/** Atalho "Reportar" da barra do topo: o formulário completo sobre a tela atual. */
@Component({
  selector: 'app-reportar-dialog',
  standalone: true,
  imports: [ContatoCamposComponent, FormsModule],
  templateUrl: './reportar-dialog.component.html',
  styleUrl: './reportar-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReportarDialogComponent extends ReportarFormulario {}
