import { ChangeDetectionStrategy, Component } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { ReportarFormulario } from '../reportar-formulario';

/** Atalho "Reportar" da barra do topo: o formulário completo sobre a tela atual. */
@Component({
  selector: 'app-reportar-dialog',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './reportar-dialog.component.html',
  styleUrl: './reportar-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReportarDialogComponent extends ReportarFormulario {}
