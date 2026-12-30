import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { Observable, finalize } from 'rxjs';
import { CepFormatDirective, formatCep } from '../cadastro/directives/cep-format.directive';
import { TelefoneFormatDirective, formatTelefone } from '../cadastro/directives/telefone-format.directive';
import { ViacepService } from '../cadastro/services/viacep.service';
import { AuthService } from '../../core/services/auth.service';
import { MinhaFotoService } from '../../core/services/minha-foto.service';
import { CampoFotoComponent } from '../../shared/ui/foto/campo-foto.component';
import { MeuPerfilApiService } from './meu-perfil-api.service';
import type { MeuPerfil, MeuPerfilEndereco, MeuPerfilInput } from './meu-perfil.types';

type Aba = 'dados' | 'endereco' | 'seguranca';

const UFS = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
  'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
] as const;

function mensagemErro(err: unknown, fallback: string): string {
  const msg = (err as { message?: unknown } | null)?.message;
  return typeof msg === 'string' && msg.trim() ? msg.trim() : fallback;
}

/** Nova senha e confirmação iguais. */
function senhasIguais(group: AbstractControl): ValidationErrors | null {
  const nova = group.get('novaSenha')?.value;
  const conf = group.get('confirmarNovaSenha')?.value;
  return nova && conf && nova !== conf ? { senhasDiferentes: true } : null;
}

/**
 * "Meu perfil": o próprio usuário consulta e altera nome, telefone, endereço, senha e e-mail.
 * O e-mail só muda depois da confirmação pelo link enviado ao novo endereço.
 * Perfil de acesso e pátio não são alterados aqui.
 */
@Component({
  selector: 'app-meu-perfil-page',
  standalone: true,
  imports: [CampoFotoComponent, ReactiveFormsModule, MatSnackBarModule, CepFormatDirective, TelefoneFormatDirective],
  templateUrl: './meu-perfil-page.component.html',
  styleUrl: './meu-perfil-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeuPerfilPageComponent {
  private readonly api = inject(MeuPerfilApiService);
  private readonly viacep = inject(ViacepService);
  private readonly snack = inject(MatSnackBar);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly auth = inject(AuthService);
  readonly foto = inject(MinhaFotoService);

  readonly ufs = UFS;
  readonly aba = signal<Aba>('dados');
  readonly perfil = signal<MeuPerfil | null>(null);
  readonly carregando = signal(true);
  readonly erroCarga = signal<string | null>(null);
  readonly salvando = signal(false);
  readonly enviandoFoto = signal(false);
  readonly trocandoSenha = signal(false);
  readonly trocandoEmail = signal(false);
  /** Novo e-mail que aguarda confirmação pelo link (o e-mail da conta ainda não mudou). */
  readonly emailPendente = signal<string | null>(null);
  readonly buscandoCep = signal(false);
  readonly avisoCep = signal<string | null>(null);

  readonly form = this.fb.nonNullable.group({
    nome: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(150)]],
    telefone: ['', [Validators.pattern(/^\(\d{2}\) \d{4,5}-\d{4}$/)]],
    cep: ['', [Validators.pattern(/^\d{5}-\d{3}$/)]],
    logradouro: ['', [Validators.maxLength(150)]],
    numero: ['', [Validators.maxLength(20)]],
    complemento: ['', [Validators.maxLength(100)]],
    bairro: ['', [Validators.maxLength(100)]],
    cidade: ['', [Validators.maxLength(100)]],
    estado: [''],
  });

  readonly senhaForm = this.fb.nonNullable.group(
    {
      senhaAtual: ['', Validators.required],
      novaSenha: ['', [Validators.required, Validators.minLength(6)]],
      confirmarNovaSenha: ['', Validators.required],
    },
    { validators: senhasIguais },
  );

  readonly emailForm = this.fb.nonNullable.group({
    novoEmail: ['', [Validators.required, Validators.email, Validators.maxLength(256)]],
    senhaAtual: ['', Validators.required],
  });

  constructor() {
    this.carregar();
  }

  carregar(): void {
    this.carregando.set(true);
    this.erroCarga.set(null);
    this.api
      .obter()
      .pipe(
        finalize(() => this.carregando.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (p) => this.aplicarPerfil(p),
        error: (err) => this.erroCarga.set(mensagemErro(err, 'Não foi possível carregar seu perfil.')),
      });
  }

  selecionarAba(a: Aba): void {
    this.aba.set(a);
  }

  buscarCep(): void {
    const cep = this.form.controls.cep.value;
    if (cep.replace(/\D/g, '').length !== 8) return;
    this.buscandoCep.set(true);
    this.avisoCep.set(null);
    this.viacep
      .buscarPorCep(cep)
      .pipe(
        finalize(() => this.buscandoCep.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((e) => {
        if (!e) {
          this.avisoCep.set('CEP não encontrado. Preencha o endereço manualmente.');
          return;
        }
        this.form.patchValue({
          logradouro: e.logradouro || this.form.controls.logradouro.value,
          bairro: e.bairro || this.form.controls.bairro.value,
          cidade: e.cidade || this.form.controls.cidade.value,
          estado: e.estado || this.form.controls.estado.value,
        });
      });
  }

  salvar(): void {
    const p = this.perfil();
    if (!p || this.salvando()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const erroEndereco = this.validarEndereco();
    if (erroEndereco) {
      this.aba.set('endereco');
      this.snack.open(erroEndereco, 'Fechar', { duration: 5000 });
      return;
    }

    this.salvando.set(true);
    this.api
      .atualizar(this.montarInput(p))
      .pipe(
        finalize(() => this.salvando.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (atualizado) => {
          this.aplicarPerfil(atualizado);
          this.snack.open('Perfil atualizado.', 'Fechar', { duration: 4000 });
        },
        error: (err) =>
          this.snack.open(mensagemErro(err, 'Não foi possível salvar o perfil.'), 'Fechar', { duration: 6000 }),
      });
  }

  alterarSenha(): void {
    if (this.trocandoSenha()) return;
    if (this.senhaForm.invalid) {
      this.senhaForm.markAllAsTouched();
      return;
    }
    this.trocandoSenha.set(true);
    this.api
      .alterarSenha(this.senhaForm.getRawValue())
      .pipe(
        finalize(() => this.trocandoSenha.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.senhaForm.reset();
          this.snack.open('Senha alterada com sucesso.', 'Fechar', { duration: 4000 });
        },
        error: (err) =>
          this.snack.open(mensagemErro(err, 'Não foi possível alterar a senha.'), 'Fechar', { duration: 6000 }),
      });
  }

  /** Pede a troca: a API envia um link ao novo e-mail; a conta só muda depois da confirmação. */
  alterarEmail(): void {
    if (this.trocandoEmail()) return;
    // Espaços colados junto do e-mail não devem invalidar o campo.
    const campoEmail = this.emailForm.controls.novoEmail;
    if (campoEmail.value !== campoEmail.value.trim()) campoEmail.setValue(campoEmail.value.trim());
    if (this.emailForm.invalid) {
      this.emailForm.markAllAsTouched();
      return;
    }
    const v = this.emailForm.getRawValue();
    const novoEmail = v.novoEmail;
    if (novoEmail.toLowerCase() === (this.perfil()?.email ?? '').trim().toLowerCase()) {
      this.snack.open('O novo e-mail deve ser diferente do atual.', 'Fechar', { duration: 5000 });
      return;
    }

    this.trocandoEmail.set(true);
    this.api
      .solicitarTrocaEmail({ novoEmail, senhaAtual: v.senhaAtual })
      .pipe(
        finalize(() => this.trocandoEmail.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (r) => {
          this.emailForm.reset();
          this.emailPendente.set(r.novoEmail);
          this.snack.open('Enviamos o link de confirmação para o novo e-mail.', 'Fechar', { duration: 5000 });
        },
        error: (err) =>
          this.snack.open(mensagemErro(err, 'Não foi possível solicitar a troca de e-mail.'), 'Fechar', {
            duration: 6000,
          }),
      });
  }

  salvarFoto(arquivo: File): void {
    this.executarFoto(this.foto.gravar(arquivo), 'Foto salva.', 'Não foi possível salvar a foto.');
  }

  removerFoto(): void {
    this.executarFoto(this.foto.remover(), 'Foto removida.', 'Não foi possível remover a foto.');
  }

  private executarFoto(acao: Observable<unknown>, sucesso: string, falha: string): void {
    if (this.enviandoFoto()) return;
    this.enviandoFoto.set(true);
    acao
      .pipe(
        finalize(() => this.enviandoFoto.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => this.snack.open(sucesso, 'Fechar', { duration: 4000 }),
        error: (err) => this.snack.open(mensagemErro(err, falha), 'Fechar', { duration: 6000 }),
      });
  }

  private aplicarPerfil(p: MeuPerfil): void {
    this.perfil.set(p);
    if (p.fotoUrl !== undefined) this.foto.definir(p.fotoUrl);
    const pendente = this.emailPendente();
    if (pendente && pendente.toLowerCase() === (p.email ?? '').toLowerCase()) {
      // A troca foi confirmada (em outra aba ou dispositivo): o e-mail já é o novo.
      this.emailPendente.set(null);
      this.auth.atualizarEmailDaSessao(p.usuarioId, p.email!);
    }
    const e = p.endereco;
    this.form.reset({
      nome: p.nome ?? '',
      telefone: p.telefone ? formatTelefone(p.telefone) : '',
      cep: e?.cep ? formatCep(e.cep) : '',
      logradouro: e?.logradouro ?? '',
      numero: e?.numero ?? '',
      complemento: e?.complemento ?? '',
      bairro: e?.bairro ?? '',
      cidade: e?.cidade ?? '',
      estado: e?.estado ?? '',
    });

    const pessoais = ['nome', 'cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'estado'] as const;
    for (const c of pessoais) {
      if (p.podeEditarDadosPessoais) this.form.controls[c].enable();
      else this.form.controls[c].disable();
    }
  }

  /** Endereço em branco não altera; preenchido exige CEP, logradouro, cidade e UF (mesma regra da API). */
  private validarEndereco(): string | null {
    const v = this.form.getRawValue();
    const algum = [v.cep, v.logradouro, v.numero, v.complemento, v.bairro, v.cidade, v.estado].some((x) => x.trim());
    if (!this.perfil()?.podeEditarDadosPessoais || !algum) return null;
    if (!v.cep.trim() || !v.logradouro.trim() || !v.cidade.trim() || !v.estado.trim()) {
      return 'Para salvar o endereço, informe CEP, logradouro, cidade e UF.';
    }
    return null;
  }

  private montarInput(p: MeuPerfil): MeuPerfilInput {
    const v = this.form.getRawValue();
    const endereco: MeuPerfilEndereco = {
      cep: v.cep || null,
      logradouro: v.logradouro || null,
      numero: v.numero || null,
      complemento: v.complemento || null,
      bairro: v.bairro || null,
      cidade: v.cidade || null,
      estado: v.estado || null,
    };
    return {
      nome: p.podeEditarDadosPessoais ? v.nome : p.nome,
      telefone: v.telefone || null,
      endereco: p.podeEditarDadosPessoais ? endereco : null,
    };
  }
}
