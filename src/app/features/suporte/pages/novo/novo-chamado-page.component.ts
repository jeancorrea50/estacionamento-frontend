import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';

import { AuthService } from '../../../../core/services/auth.service';
import { ContatoCamposComponent } from '../../../backlog/components/contato-campos.component';
import { ReportarFormulario } from '../../../backlog/components/reportar-formulario';
import type { TipoChamado } from '../../../backlog/models/chamado.models';
import { telasDoSistema } from '../../../backlog/utils/telas-sistema.util';
import { SUPORTE_CHAMADOS_ROUTE, SUPORTE_ROUTE } from '../../suporte-rotas';
import { ASSUNTOS } from '../../utils/situacao-cliente.util';

/** Abrir chamado em 3 passos. O envio é o mesmo do atalho "Reportar" (ReportarFormulario). */
@Component({
  selector: 'app-novo-chamado-page',
  standalone: true,
  imports: [ContatoCamposComponent, FormsModule],
  templateUrl: './novo-chamado-page.component.html',
  styleUrl: './novo-chamado-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NovoChamadoPageComponent extends ReportarFormulario implements OnDestroy {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly tituloPasso = viewChild<ElementRef<HTMLElement>>('tituloPasso');

  readonly passos = ['Seu relato', 'Fotos e vídeos', 'Revisar e enviar'];
  readonly passo = signal(0);
  readonly assuntos = ASSUNTOS;
  readonly assunto = computed(() => ASSUNTOS.find((a) => a.tipo === this.r()?.tipo) ?? ASSUNTOS[0]);
  readonly telaNome = computed(
    () => telasDoSistema().find((t) => t.rota === this.r()?.telaRota)?.nome ?? 'Geral / não sei',
  );
  readonly usuario = this.auth.getLoggedUser()?.username ?? '';
  readonly patio = () => {
    const p = this.auth.getSessionEstacionamento();
    return p?.razaoSocial?.trim() || p?.nome?.trim() || '';
  };

  constructor() {
    super();
    const chave = inject(ActivatedRoute).snapshot.queryParamMap.get('tipo');
    this.reportar.abrirNaPagina((ASSUNTOS.find((a) => a.chave === chave) ?? ASSUNTOS[0]).tipo);
  }

  ngOnDestroy(): void {
    this.reportar.sairDaPagina();
  }

  /** Aqui a orientação fica no próprio campo, sem modelo para apagar. */
  protected override modelo(_tipo: TipoChamado): string {
    return '';
  }

  irPara(passo: number): void {
    if (this.enviando() || this.criadoId() !== null) return;
    if (passo > 0 && !this.relatoValido()) {
      this.passo.set(0);
      return;
    }
    this.erro.set('');
    this.passo.set(passo);
    // Leitor de tela e teclado seguem para o passo novo.
    setTimeout(() => this.tituloPasso()?.nativeElement.focus());
  }

  avancar(): void {
    if (this.passo() < 2) this.irPara(this.passo() + 1);
    else void this.enviar();
  }

  podeSair(): boolean {
    // Encerrou a sessão: não há o que confirmar.
    return !this.auth.isLoggedIn() || this.podeDescartar();
  }

  override cancelar(): void {
    void this.router.navigateByUrl(SUPORTE_ROUTE);
  }

  verChamado(id: number): void {
    void this.router.navigate([SUPORTE_CHAMADOS_ROUTE, id]);
  }

  protected override aoRegistrar(id: number): void {
    this.verChamado(id);
  }
}
