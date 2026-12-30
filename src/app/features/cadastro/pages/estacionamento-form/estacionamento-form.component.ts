import {
  ChangeDetectorRef,
  Component,
  NgZone,
  OnInit,
  OnDestroy,
  inject,
  DestroyRef,
  isDevMode
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  Subscription,
  combineLatest,
  debounceTime,
  distinctUntilChanged,
  filter,
  finalize,
  map,
  switchMap
} from 'rxjs';
import { startWith } from 'rxjs/operators';
import { CommonModule } from '@angular/common';
import {
  ReactiveFormsModule,
  FormBuilder,
  FormControl,
  FormGroup,
  FormArray,
  Validators,
  AbstractControl,
  ValidationErrors,
  ValidatorFn
} from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { EstacionamentoService, type EstacionamentoFormValue } from '../../services/estacionamento.service';
import { FOTO_LIMITES, FOTO_TIPOS_ACEITOS, reduzirFoto, tamanhoLegivel } from '../../../../shared/ui/foto/foto.util';
import { mensagemErroApi } from '../../../../shared/utils/mensagem-erro-api';
import { EstacionamentoFotosService, type FotoItem } from '../../services/estacionamento-fotos.service';
import { ViacepService } from '../../services/viacep.service';
import { EstacionamentoFormStepService } from '../../services/estacionamento-form-step.service';
import { ToastService } from '../../../../core/api/services/toast.service';
import type { ApiError } from '../../../../core/api/models/api-error.model';
import { AuthService } from '../../../../core/services/auth.service';
import { PermissionCacheService } from '../../../../core/services/permission-cache.service';
import { BancoDadosConexaoService } from '../../../gerenciamento/services/banco-dados-conexao.service';
import type { BancoDadosConexaoSelect } from '../../../gerenciamento/models/banco-dados-conexao.models';
import type { TipoTarifaAvulsa } from '../../../configuracoes/models/estacionamento-configuracao.models';
import { documentoValidator } from '../../validators/documento.validator';
import { TipoPessoa, type EstacionamentoPayloadMergeContext } from '../../models/estacionamento.dto';
import { CnpjFormatDirective, formatCnpj as formatCnpjDigits } from '../../directives/cnpj-format.directive';
import { CpfFormatDirective, formatCpf } from '../../directives/cpf-format.directive';
import { TelefoneFormatDirective, formatTelefone } from '../../directives/telefone-format.directive';
import { CepFormatDirective } from '../../directives/cep-format.directive';
import {
  chavePixInputMode,
  chavePixMaxLength,
  formatChavePix
} from '../../utils/chave-pix-format';
import {
  formValueToEstacionamentoPayload,
  montarPayloadSalvarAbaDadosBancarios,
  extrairContaBancariaDaRespostaApi,
  contaBancariaRegistroComDadosRelevantes,
  OBSERVACAO_MAX_LENGTH,
  type FormValue
} from './estacionamento-form.mapper';
import { BANCOS_BRASIL, bancoToOption } from '../../data/bancos-brasil';
import { CnpjFormValue } from '../../models/brasilapi-cnpj.model';
import { CnpjLookupResult, CnpjService } from '../../services/cnpj.service';
import { EnderecoGeolocalizacaoService } from '../../services/endereco-geolocalizacao.service';
import { escolherEnderecoParaGeocode } from '../../services/endereco-geolocalizacao.util';
import { firstValueFrom } from 'rxjs';
import { MatDialog } from '@angular/material/dialog';
import { abrirConfirmacaoCadastro } from '../../components/cadastro-confirm-dialog/cadastro-confirm-dialog.component';
import { BrasilMapaComponent } from '../../../../shared/maps/brasil-mapa.component';
import {
  arredondarCoordenada,
  coordenadaNoBrasil,
  linkGoogleMaps
} from '../../../../shared/maps/ponto-mapa.model';

const MAX_FOTOS = 4;
const MAX_CONTATOS_COMPLEMENTARES = 5;

/** Telefone do responsável: mínimo de dígitos (com DDD). */
function telefoneContatoMinDigitosValidator(minDigitos = 10): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const d = String(control.value ?? '').replace(/\D/g, '');
    if (!d.length) return null;
    return d.length >= minDigitos ? null : { telefoneContato: { min: minDigitos, atual: d.length } };
  };
}

@Component({
  selector: 'app-Estacionamento-form',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    CnpjFormatDirective,
    CpfFormatDirective,
    TelefoneFormatDirective,
    CepFormatDirective,
    BrasilMapaComponent
  ],
  templateUrl: './estacionamento-form.component.html',
  styleUrls: ['./estacionamento-form.component.scss']
})
export class EstacionamentoFormComponent implements OnInit, OnDestroy {
  form!: FormGroup;
  id: number | null = null;
  loading = false;
  salvando = false;
  /** Somente botão Salvar da aba Dados Bancários (edição). */
  salvandoDadosBancarios = false;
  erro: string | null = null;
  errosCamposSalvar: string[] = [];
  /** Accordion "Dados complementares": inicia fechado. */
  complementaresOpen = false;
  /** Accordion "Contatos (Responsável legal e complementares)": inicia fechado. */
  contatosOpen = false;
  /** PDF do contrato; enviado como `contrato` (byte[] em base64) no POST/PUT. */
  contratoPdf: File | null = null;
  contratoPdfError: string | null = null;
  /** Endereços retornados por ObterPorId; preservados no payload ao alterar. */
  loadedEnderecos: Record<string, unknown>[] = [];
  /** Merge do GET (datas, conta bruta) para PUT completo sem perder auditoria/ids. */
  private payloadMerge: EstacionamentoPayloadMergeContext | null = null;
  /** Fotos do backend (listar/upload/deletar via API). Máximo 4. */
  fotoItems: FotoItem[] = [];
  fotoError: string | null = null;
  /** Loading da listagem de fotos (BuscarFotos). */
  fotoLoading = false;
  /** Loading do upload (UploadFotos). */
  fotoUploading = false;
  /** Loading da remoção (DeletarFotos). */
  fotoDeleting = false;
  /** Opções de perfil BancoDadosConexao (Admin). */
  conexoesOpcoes: BancoDadosConexaoSelect[] = [];
  readonly isAdmin = inject(AuthService).isAdmin();
  private readonly permissionCache = inject(PermissionCacheService);
  private readonly bancoDadosApi = inject(BancoDadosConexaoService);

  /** Mesmas permissões das rotas de foto na API. */
  get podeEnviarFoto(): boolean {
    return this.permissionCache.allows('estacionamento', 'gravar');
  }

  get podeDefinirFotoPrincipal(): boolean {
    return this.permissionCache.allows('estacionamento', 'alterar');
  }

  get podeRemoverFoto(): boolean {
    return this.permissionCache.allows('estacionamento', 'excluir');
  }

  get podePersistirEstacionamento(): boolean {
    if (this.isAdmin || this.permissionCache.has('*')) return true;
    return this.id == null
      ? this.permissionCache.allows('estacionamento', 'gravar')
      : this.permissionCache.allows('estacionamento', 'alterar');
  }
  private readonly auth = inject(AuthService);
  /** URL da foto em exibição ampliada (lightbox). */
  fotoAmpliadaUrl: string | null = null;
  /** True quando o usuário arrasta arquivos sobre a zona de drop. */
  fotoDragOver = false;
  readonly fotoTiposAceitos = FOTO_TIPOS_ACEITOS;
  readonly fotoLimite = `até ${FOTO_LIMITES.Estacionamento.ladoMaximo} px e ${tamanhoLegivel(FOTO_LIMITES.Estacionamento.bytesMaximos)}`;

  /** Consulta de CNPJ unificada (via `CnpjService`) com tratamento de timeout/erros por status. */
  cnpjLoading = false;
  cnpjError: string | null = null;
  cnpjSuccess: string | null = null;
  private ultimoCnpjConsultado = '';

  private stepService = inject(EstacionamentoFormStepService);
  private destroyRef = inject(DestroyRef);
  private enderecoGeo = inject(EnderecoGeolocalizacaoService);
  readonly observacaoMaxLength = OBSERVACAO_MAX_LENGTH;

  /** `observacao` fica na raiz do form, mas o campo está dentro do bloco `formGroupName="pessoa"`. */
  get observacaoControl(): FormControl<string | null> {
    return this.form.get('observacao') as FormControl<string | null>;
  }
  readonly diasSemana = [
    { valor: 1, sigla: 'Seg' },
    { valor: 2, sigla: 'Ter' },
    { valor: 3, sigla: 'Qua' },
    { valor: 4, sigla: 'Qui' },
    { valor: 5, sigla: 'Sex' },
    { valor: 6, sigla: 'Sáb' },
    { valor: 7, sigla: 'Dom' }
  ];
  private cnpjService = inject(CnpjService);
  private readonly dialog = inject(MatDialog);
  private titularSyncSub?: Subscription;

  constructor(
    private fb: FormBuilder,
    private router: Router,
    private route: ActivatedRoute,
    private EstacionamentoService: EstacionamentoService,
    private fotosService: EstacionamentoFotosService,
    private viacep: ViacepService,
    private toast: ToastService,
    private cdr: ChangeDetectorRef,
    private ngZone: NgZone
  ) {}

  get isTaxa(): boolean {
    return this.form.get('tipoTaxaMensalidade')?.value === 'taxa';
  }

  get isMensalidade(): boolean {
    return this.form.get('tipoTaxaMensalidade')?.value === 'mensalidade';
  }

  /** Placeholder da chave PIX conforme o tipo selecionado. */
  get chavePixPlaceholder(): string {
    switch (this.form?.get('tipoChave')?.value as number | null) {
      case 1:
        return '000.000.000-00';
      case 2:
        return '00.000.000/0000-00';
      case 3:
        return 'email@exemplo.com';
      case 4:
        return '(00) 00000-0000';
      case 5:
        return 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx';
      default:
        return 'Informe a chave conforme o tipo selecionado';
    }
  }

  get chavePixMaxLength(): number {
    return chavePixMaxLength(this.form?.get('tipoChave')?.value);
  }

  get chavePixInputMode(): string {
    return chavePixInputMode(this.form?.get('tipoChave')?.value);
  }

  get isNovo(): boolean {
    return this.id == null;
  }

  /** Query da lista, JWT da sessão ou valor já carregado no form. */
  private resolverCodExportacaoConsulta(): string | undefined {
    const query = this.route.snapshot.queryParamMap.get('codExportacao')?.trim();
    if (query) return query;
    const doJwt = this.auth.resolveCodExportacao()?.trim();
    if (doJwt) return doJwt;
    const doForm = String(this.form?.get('codExportacao')?.value ?? '').trim();
    return doForm || undefined;
  }

  private preservarCodExportacaoNaRota(cod: string | null | undefined): void {
    const valor = String(cod ?? '').trim();
    if (!valor || this.id == null) return;
    const atual = this.route.snapshot.queryParamMap.get('codExportacao')?.trim();
    if (atual === valor) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { codExportacao: valor },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  get currentStep(): 1 | 2 | 3 {
    return this.stepService.currentStep();
  }

  /**
   * Campos obrigatórios da etapa Cadastro ainda incorretos ou vazios (painel lateral).
   * Espelha validadores do formulário; em criação, inclui endereço principal como em `validarCamposMinimosCriacao`.
   */
  get cadastroObrigatoriosPendentesLabels(): string[] {
    if (!this.form) return [];
    const p: string[] = [];
    if (this.form.get('pessoa.cnpj')?.invalid) p.push('CNPJ');
    if (this.form.get('pessoa.nomeRazaoSocial')?.invalid) p.push('Razão social');
    if (this.form.get('responsavelLegalNome')?.invalid) p.push('Nome do responsável legal');
    if (this.form.get('responsavelLegalCpf')?.invalid) p.push('CPF do responsável legal');
    if (this.form.get('responsavelLegalEmail')?.invalid) p.push('E-mail do responsável legal');
    if (this.form.get('contatoTelefone')?.invalid) p.push('Telefone de contato');
    if (this.isNovo) {
      p.push(...this.pendenciasEnderecoPrincipalNovo());
    }
    return p;
  }

  /** Regras de endereço principal na criação (alinhado a `validarCamposMinimosCriacao`). */
  private pendenciasEnderecoPrincipalNovo(): string[] {
    const out: string[] = [];
    if (this.enderecosArray.length === 0) {
      out.push('Endereço principal');
      return out;
    }
    const principal =
      (this.enderecosArray.controls.find(
        (ctrl) => Boolean((ctrl as FormGroup).get('principal')?.value)
      ) as FormGroup | undefined) ?? (this.enderecosArray.at(0) as FormGroup);
    const getValue = (key: string) => String(principal.get(key)?.value ?? '').trim();
    if (!getValue('cep')) out.push('CEP do endereço principal');
    if (!getValue('logradouro')) out.push('Logradouro do endereço principal');
    if (!getValue('numero')) out.push('Número do endereço principal');
    if (!getValue('bairro')) out.push('Bairro do endereço principal');
    if (!getValue('cidade')) out.push('Cidade do endereço principal');
    if (!getValue('estado')) out.push('UF do endereço principal');
    return out;
  }

  /** Progresso do preenchimento da aba Cadastro (0–100) para o painel lateral. */
  get cadastroFillProgressPercent(): number {
    if (!this.form) return 0;
    const f = this.form;
    let ok = 0;
    const total = 10;
    const doc = String(f.get('pessoa.cnpj')?.value ?? '').replace(/\D/g, '');
    if (doc.length === 14) ok++;
    if (String(f.get('pessoa.nomeRazaoSocial')?.value ?? '').trim().length >= 2) ok++;
    if (String(f.get('responsavelLegalNome')?.value ?? '').trim().length >= 2) ok++;
    const cpf = String(f.get('responsavelLegalCpf')?.value ?? '').replace(/\D/g, '');
    if (cpf.length === 11) ok++;
    const email = String(f.get('responsavelLegalEmail')?.value ?? '').trim();
    if (email.length > 3 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ok++;
    const tel = String(f.get('contatoTelefone')?.value ?? '').replace(/\D/g, '');
    if (tel.length >= 10) ok++;
    if (String(f.get('pessoa.nomeFantasia')?.value ?? '').trim().length > 0) ok++;
    const enderecos = this.enderecosArray;
    if (enderecos.length > 0) {
      const eg = enderecos.at(0) as FormGroup;
      const cep = String(eg?.get('cep')?.value ?? '').replace(/\D/g, '');
      const log = String(eg?.get('logradouro')?.value ?? '').trim();
      const cid = String(eg?.get('cidade')?.value ?? '').trim();
      if (cep.length >= 8 && log.length >= 2 && cid.length >= 2) ok += 3;
    }
    return Math.min(100, Math.round((ok / total) * 100));
  }

  resumoCnpjFormatado(): string {
    const raw = String(this.form?.get('pessoa.cnpj')?.value ?? '');
    return formatCnpjDigits(raw);
  }

  ngOnInit(): void {
    this.stepService.onSaveFromHeader$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.executarSalvarDoCabecalho());

    const idParam = this.route.snapshot.paramMap.get('id');
    this.id = idParam ? +idParam : null;
    this.criarFormulario();
    if (this.id) {
      this.stepService.reset(); // edição: tudo na mesma tela, step 1 para estado consistente
      this.carregarEstacionamentoPorId();
    } else {
      this.payloadMerge = null;
      this.stepService.reset();
      this.atualizarValidadoresCnpj();
      this.aplicarSomenteLeituraEstacionamento();
    }
  }

  /** Sem gravar/alterar o formulário aberto por "Mais informações" fica só para leitura. */
  private aplicarSomenteLeituraEstacionamento(): void {
    if (!this.form) return;
    if (this.podePersistirEstacionamento) this.form.enable({ emitEvent: false });
    else this.form.disable({ emitEvent: false });
  }

  ngOnDestroy(): void {
    this.titularSyncSub?.unsubscribe();
    this.fotoItems.forEach((item) => {
      if (item.file && item.url.startsWith('blob:')) URL.revokeObjectURL(item.url);
    });
    this.fotoItems = [];
  }

  diaMarcado(valor: number): boolean {
    return this.diasSelecionados().includes(valor);
  }

  alternarDia(valor: number, evento: Event): void {
    const marcado = (evento.target as HTMLInputElement).checked;
    const proximo = new Set(this.diasSelecionados());
    if (marcado) proximo.add(valor);
    else proximo.delete(valor);
    const dias = [...proximo].sort((a, b) => a - b).join(',');
    this.form.patchValue({ diasFuncionamento: dias });
  }

  private diasSelecionados(): number[] {
    return String(this.form.get('diasFuncionamento')?.value ?? '')
      .split(',')
      .map((item) => Number(item.trim()))
      .filter((item) => item >= 1 && item <= 7);
  }

  private criarFormulario(): void {
    this.form = this.fb.group({
      id: [0],
      pessoaId: [0],
      pessoa: this.fb.group({
        id: [0],
        tipoPessoa: [2 as TipoPessoa, Validators.required], // apenas PJ
        nomeRazaoSocial: ['', [Validators.required, Validators.minLength(2)]],
        nomeFantasia: [''],
        cnpj: ['', [Validators.required]],
        /** Espelha o e-mail do responsável legal para o payload `pessoa.email` (contrato API). */
        email: [''],
        ativo: [true]
      }),
      // Dados complementares: Estrutura, Valores, Localização
      capacidadeVeiculos: [null as number | null, [Validators.min(0)]],
      capacidadeVeiculosLimpeza: [null as number | null, [Validators.min(0)]],
      tamanho: [null as number | null, [Validators.min(0)]],
      possuiSeguranca: [false],
      possuiBanheiro: [false],
      horarioAbertura: [''],
      horarioFechamento: [''],
      diasFuncionamento: ['1,2,3,4,5'],
      observacao: ['', [Validators.maxLength(OBSERVACAO_MAX_LENGTH)]],
      tipoTaxaMensalidade: [null as 'taxa' | 'mensalidade' | null],
      taxaPercentual: [{ value: null as number | null, disabled: true }, [Validators.min(0), Validators.max(100)]],
      mensalidadeValor: [{ value: null as number | null, disabled: true }, [Validators.min(0)]],
      latitude: [null as number | null],
      longitude: [null as number | null],
      // Endereços (lista para o backend)
      enderecos: this.fb.array([]),
      // Contatos (accordion): responsável legal + até 5 contatos complementares (FormArray)
      responsavelLegalNome: ['', [Validators.required, Validators.minLength(2)]],
      responsavelLegalCpf: ['', [Validators.required, documentoValidator(1 as TipoPessoa)]],
      responsavelLegalEmail: ['', [Validators.required, Validators.email]],
      contatoTelefone: ['', [Validators.required, telefoneContatoMinDigitosValidator(10)]],
      contatosComplementares: this.fb.array([]),
      contrato: [''],
      // Dados bancários (passo 2 - novo cadastro): agência e conta com número + dígito
      banco: [''],
      agenciaNumero: [''],
      agenciaDigito: [''],
      contaNumero: [''],
      contaDigito: [''],
      tipoConta: ['' as 'corrente' | 'poupanca' | ''],
      chavePix: [''],
      tipoChave: [null as 1 | 2 | 3 | 4 | 5 | null],
      contaBancariaId: [null as number | null],
      titularMesmoResponsavel: [true],
      titularRazaoSocial: [''],
      titularCnpj: [''],
      codExportacao: [''],
      isolationMode: [1 as 1 | 2],
      bancoDadosConexaoId: [null as number | null],
      ativoTenant: [true],
      // Configuração Valores (EstacionamentoConfiguracao — API separada)
      tipoTarifaAvulsa: [null as TipoTarifaAvulsa | null],
      valorAvulso: [null as number | null, [Validators.min(0)]],
      minutosToleranciaPermanencia: [null as number | null, [Validators.min(0), Validators.max(1440)]]
    });
    this.setupTaxaMensalidadeToggle();
    this.setupTitularBancarioSync();
    this.setupChavePixMask();
    this.setupCnpjBusca();
    this.setupEmailResponsavelParaPessoa();
    this.aplicarRegrasMultiTenantAdmin();
    this.carregarOpcoesConexao();
  }

  /** Remascara a chave PIX ao trocar o tipo (CPF/CNPJ/e-mail/telefone/UUID). */
  private setupChavePixMask(): void {
    this.form
      .get('tipoChave')
      ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((tipo) => {
        const atual = String(this.form.get('chavePix')?.value ?? '');
        if (!atual.trim()) return;
        const mascarado = formatChavePix(atual, tipo);
        if (mascarado !== atual) {
          this.form.get('chavePix')?.setValue(mascarado, { emitEvent: false });
        }
        this.cdr.markForCheck();
      });
  }

  onChavePixInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const tipo = this.form.get('tipoChave')?.value as number | null;
    const formatted = formatChavePix(input.value, tipo);
    if (formatted === input.value) return;

    const before = input.value.slice(0, input.selectionStart ?? 0);
    const meaningfulBefore =
      tipo === 5
        ? (before.match(/[0-9a-fA-F]/g) || []).length
        : (before.match(/\d/g) || []).length;
    this.form.get('chavePix')?.setValue(formatted, { emitEvent: false });

    // E-mail não tem máscara posicional; CPF/CNPJ/telefone/UUID reposicionam cursor.
    if (tipo === 3 || tipo == null) return;

    setTimeout(() => {
      let pos = 0;
      let count = 0;
      const isHex = tipo === 5;
      for (; pos < formatted.length && count < meaningfulBefore; pos++) {
        if (isHex ? /[0-9a-f]/i.test(formatted[pos]) : /\d/.test(formatted[pos])) count++;
      }
      input.setSelectionRange(pos, pos);
    }, 0);
  }

  /** Admin: no cadastro novo GUID/perfil obrigatório; na edição, seção só leitura. */
  private aplicarRegrasMultiTenantAdmin(): void {
    if (!this.isAdmin) return;

    const codCtrl = this.form.get('codExportacao');
    const isolamentoCtrl = this.form.get('isolationMode');
    const conexaoCtrl = this.form.get('bancoDadosConexaoId');
    const ativoCtrl = this.form.get('ativoTenant');
    const somenteLeitura = this.id != null && this.id > 0;

    const codAtual = String(codCtrl?.value ?? '').trim();
    if (!somenteLeitura) {
      codCtrl?.setValue(codAtual || this.gerarCodExportacaoGuid(), { emitEvent: false });
    }
    codCtrl?.disable({ emitEvent: false });

    ativoCtrl?.setValue(true, { emitEvent: false });
    ativoCtrl?.disable({ emitEvent: false });

    if (somenteLeitura) {
      isolamentoCtrl?.disable({ emitEvent: false });
      conexaoCtrl?.clearValidators();
      conexaoCtrl?.disable({ emitEvent: false });
      conexaoCtrl?.updateValueAndValidity({ emitEvent: false });
      return;
    }

    isolamentoCtrl?.enable({ emitEvent: false });
    conexaoCtrl?.enable({ emitEvent: false });
    conexaoCtrl?.setValidators([Validators.required]);
    conexaoCtrl?.updateValueAndValidity({ emitEvent: false });
  }

  /** GUID aleatório (máx. 36) para CodExportacao — usuário não edita. */
  private gerarCodExportacaoGuid(): string {
    try {
      if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
      }
    } catch {
      /* fallback abaixo */
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  private carregarOpcoesConexao(): void {
    if (!this.auth.isAdmin()) return;
    this.bancoDadosApi.listarOpcoes().subscribe({
      next: (op) => {
        this.conexoesOpcoes = op?.conexoes ?? [];
      },
      error: () => {
        this.conexoesOpcoes = [];
      },
    });
  }

  /** Mantém `pessoa.email` alinhado ao e-mail do responsável (campo exibido na UI). */
  private setupEmailResponsavelParaPessoa(): void {
    const resp = this.form.get('responsavelLegalEmail');
    const pessoaEmail = this.form.get('pessoa.email');
    if (!resp || !pessoaEmail) return;
    resp.valueChanges.pipe(startWith(resp.value), takeUntilDestroyed(this.destroyRef)).subscribe((v) => {
      const s = typeof v === 'string' ? v.trim() : '';
      pessoaEmail.setValue(s, { emitEvent: false });
    });
  }

  /**
   * Busca automática por CNPJ com debounce, distinct e cancelamento.
   * Mantém blur como reforço, sem botão dedicado.
   */
  private setupCnpjBusca(): void {
    const docControl = this.form.get('pessoa.cnpj');
    if (!docControl) return;
    docControl.valueChanges
      .pipe(
        map((v) => this.cnpjService.normalizeCnpj(v)),
        debounceTime(700),
        distinctUntilChanged(),
        filter((v) => v.length > 0),
        switchMap((v) => {
          this.cnpjLoading = true;
          this.cnpjError = null;
          this.cnpjSuccess = null;
          this.cdr.markForCheck();
          return this.cnpjService.consultarCnpj(v);
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (result) => {
          this.cnpjLoading = false;
          this.handleConsultaCnpjResult(result);
          this.cdr.markForCheck();
        },
        error: () => {
          this.cnpjLoading = false;
          this.cnpjError = 'Não foi possível consultar os dados do CNPJ no momento.';
          this.cnpjSuccess = null;
          this.cdr.markForCheck();
        }
      });
  }

  /** Dispara busca ao sair do CNPJ (evita depender só do debounce). */
  onCnpjBlur(): void {
    const docControl = this.form.get('pessoa.cnpj');
    docControl?.markAsTouched();
    const cnpj = docControl?.value ?? '';
    const normalized = this.cnpjService.normalizeCnpj(cnpj);
    if (this.cnpjLoading || !normalized) return;
    if (normalized === this.ultimoCnpjConsultado && !this.cnpjError) return;
    this.cnpjLoading = true;
    this.cnpjError = null;
    this.cnpjSuccess = null;
    this.cdr.markForCheck();
    this.cnpjService.consultarCnpj(normalized).subscribe({
      next: (result) => {
        this.cnpjLoading = false;
        this.handleConsultaCnpjResult(result);
        this.cdr.markForCheck();
      },
      error: () => {
        this.cnpjLoading = false;
        this.cnpjError = 'Não foi possível consultar os dados do CNPJ no momento.';
        this.cnpjSuccess = null;
        this.cdr.markForCheck();
      }
    });
  }

  private handleConsultaCnpjResult(result: CnpjLookupResult): void {
    this.ultimoCnpjConsultado = result.normalizedCnpj;
    this.cnpjError = null;
    this.cnpjSuccess = null;

    if (result.status === 'success' && result.data) {
      this.applyCnpjBrasilApiToForm(result.data);
      this.cnpjSuccess = result.message;
      return;
    }

    if (result.status !== 'incomplete') {
      this.cnpjError = result.message;
      return;
    }

    if (this.form.get('pessoa.cnpj')?.touched) {
      this.cnpjError = result.message;
    }
  }

  private applyCnpjBrasilApiToForm(value: CnpjFormValue): void {
    const isEmpty = (v: unknown) => v == null || String(v).trim() === '';
    const pessoa = this.form.get('pessoa');
    if (!pessoa) return;

    if (value.razaoSocial && isEmpty(pessoa.get('nomeRazaoSocial')?.value)) {
      pessoa.get('nomeRazaoSocial')?.setValue(value.razaoSocial, { emitEvent: false });
    }
    if (value.nomeFantasia && isEmpty(pessoa.get('nomeFantasia')?.value)) {
      pessoa.get('nomeFantasia')?.setValue(value.nomeFantasia, { emitEvent: false });
    }
    const ativoControl = pessoa.get('ativo');
    if (ativoControl?.pristine) {
      ativoControl.setValue(value.ativo, { emitEvent: false });
    }
    const emailCnpj = value.email?.trim();
    if (emailCnpj && isEmpty(this.form.get('responsavelLegalEmail')?.value)) {
      this.form.get('responsavelLegalEmail')?.setValue(emailCnpj, { emitEvent: true });
    }
    const telDigits = (value.telefone ?? '').replace(/\D/g, '');
    if (telDigits.length >= 10 && isEmpty(this.form.get('contatoTelefone')?.value)) {
      this.form.get('contatoTelefone')?.setValue(formatTelefone(telDigits), { emitEvent: false });
    }

    if (value.endereco) {
      const arr = this.enderecosArray;
      const patchEndereco = (end: FormGroup) => {
        const e = value.endereco!;
        if (e.logradouro && isEmpty(end.get('logradouro')?.value)) {
          end.get('logradouro')?.setValue(e.logradouro, { emitEvent: false });
        }
        if (e.numero && isEmpty(end.get('numero')?.value)) {
          end.get('numero')?.setValue(e.numero, { emitEvent: false });
        }
        if (e.complemento && isEmpty(end.get('complemento')?.value)) {
          end.get('complemento')?.setValue(e.complemento, { emitEvent: false });
        }
        if (e.bairro && isEmpty(end.get('bairro')?.value)) {
          end.get('bairro')?.setValue(e.bairro, { emitEvent: false });
        }
        if (e.cidade && isEmpty(end.get('cidade')?.value)) {
          end.get('cidade')?.setValue(e.cidade, { emitEvent: false });
        }
        if (e.estado && isEmpty(end.get('estado')?.value)) {
          end.get('estado')?.setValue(e.estado, { emitEvent: false });
        }
        if (e.cep && isEmpty(end.get('cep')?.value)) {
          end.get('cep')?.setValue(e.cep, { emitEvent: false });
        }
      };

      if (arr.length === 0) {
        arr.push(
          this.criarGrupoEndereco({
            principal: true,
            tipoEndereco: 1,
            cep: value.endereco.cep ?? '',
            logradouro: value.endereco.logradouro ?? '',
            numero: value.endereco.numero ?? '',
            complemento: value.endereco.complemento ?? '',
            bairro: value.endereco.bairro ?? '',
            cidade: value.endereco.cidade ?? '',
            estado: value.endereco.estado ?? ''
          })
        );
      } else {
        patchEndereco(arr.at(0) as FormGroup);
      }
      this.complementaresOpen = true;
    }

    if (this.form.get('titularMesmoResponsavel')?.value === true) {
      this.syncTitularFromPessoa();
    }
  }

  /** Habilita/desabilita campos Taxa e Mensalidade conforme o radio selecionado. */
  private setupTaxaMensalidadeToggle(): void {
    const tipo = this.form.get('tipoTaxaMensalidade');
    const taxa = this.form.get('taxaPercentual');
    const mensalidade = this.form.get('mensalidadeValor');
    tipo?.valueChanges.subscribe((v: 'taxa' | 'mensalidade' | null) => {
      if (v === 'taxa') {
        taxa?.enable();
        mensalidade?.disable();
        mensalidade?.setValue(null);
      } else if (v === 'mensalidade') {
        taxa?.disable();
        taxa?.setValue(null);
        mensalidade?.enable();
      } else {
        taxa?.disable();
        mensalidade?.disable();
        taxa?.setValue(null);
        mensalidade?.setValue(null);
      }
    });
  }

  /** Sincroniza titular bancário com Pessoa (responsável) quando titularMesmoResponsavel é true. */
  private setupTitularBancarioSync(): void {
    const pessoa = this.form.get('pessoa');
    const razao = pessoa?.get('nomeRazaoSocial');
    const doc = pessoa?.get('cnpj');
    const titularMesmo = this.form.get('titularMesmoResponsavel');
    if (!razao || !doc || !titularMesmo) return;
    const sub = new Subscription();
    sub.add(
      combineLatest([
        razao.valueChanges.pipe(startWith(razao.value)),
        doc.valueChanges.pipe(startWith(doc.value)),
        titularMesmo.valueChanges.pipe(startWith(titularMesmo.value))
      ]).subscribe(() => {
        if (this.form.get('titularMesmoResponsavel')?.value === true) {
          this.syncTitularFromPessoa();
        }
      })
    );
    sub.add(
      titularMesmo.valueChanges.pipe(startWith(titularMesmo.value)).subscribe((usaPadrao: boolean) => {
        this.atualizarValidadoresTitular(!!usaPadrao);
      })
    );
    this.titularSyncSub = sub;
    this.syncTitularFromPessoa();
    this.atualizarValidadoresTitular(titularMesmo.value);
  }

  private syncTitularFromPessoa(): void {
    const pessoa = this.form.get('pessoa');
    const razao = pessoa?.get('nomeRazaoSocial')?.value ?? '';
    const doc = pessoa?.get('cnpj')?.value ?? '';
    this.form.patchValue({
      titularRazaoSocial: razao,
      titularCnpj: doc
    }, { emitEvent: false });
  }

  private atualizarValidadoresTitular(usaTitularPadrao: boolean): void {
    const razao = this.form.get('titularRazaoSocial');
    const cnpj = this.form.get('titularCnpj');
    if (!razao || !cnpj) return;
    razao.clearValidators();
    cnpj.clearValidators();
    if (!usaTitularPadrao) {
      razao.addValidators([Validators.required, Validators.minLength(2)]);
      cnpj.addValidators([Validators.required, documentoValidator(2 as TipoPessoa)]);
    }
    razao.updateValueAndValidity();
    cnpj.updateValueAndValidity();
  }

  /** Usuário clicou em "Titular diferente?" — revela bloco e permite editar titular. */
  abrirTitularDiferente(): void {
    this.form.patchValue({ titularMesmoResponsavel: false });
    this.atualizarValidadoresTitular(false);
  }

  /** Volta a usar o titular do responsável (Pessoa). */
  usarTitularDoResponsavel(): void {
    this.form.patchValue({ titularMesmoResponsavel: true });
    this.syncTitularFromPessoa();
    this.atualizarValidadoresTitular(true);
  }

  get titularMesmoResponsavel(): boolean {
    return this.form.get('titularMesmoResponsavel')?.value === true;
  }

  /** CNPJ do titular formatado para exibição no resumo. */
  get titularCnpjFormatted(): string {
    const raw = this.form.get('titularCnpj')?.value ?? '';
    const digits = String(raw).replace(/\D/g, '');
    return digits.length === 14 ? formatCnpjDigits(digits) : raw;
  }

  /** Validação só dos campos da aba Dados Bancários (titular diferente). */
  get bankTabInvalid(): boolean {
    if (this.currentStep !== 2) return false;
    if (this.form.get('titularMesmoResponsavel')?.value === false) {
      return !!(
        this.form.get('titularRazaoSocial')?.invalid ||
        this.form.get('titularCnpj')?.invalid
      );
    }
    return false;
  }

  /** GET por id — recarrega apenas campos exibidos em Dados Bancários após salvar. */
  carregarDadosBancarios(): void {
    if (this.id == null) return;
    this.EstacionamentoService.obterPorId(this.id, this.resolverCodExportacaoConsulta()).subscribe({
      next: (dto) => {
        this.ngZone.run(() => {
          if (dto) {
            this.payloadMerge = dto.payloadMerge ?? null;
            this.aplicarDadosBancariosDoDto(dto);
            this.atualizarFlagsTitularDoDto(dto);
          }
          this.cdr.markForCheck();
        });
      },
      error: () => {
        this.toast.error('Não foi possível recarregar os dados bancários.');
      }
    });
  }

  /**
   * Persiste dados bancários com PUT /api/Estacionamento no mesmo body completo do estacionamento
   * (`contaBancaria` atualizado a partir do formulário + merge do GET).
   * Cadastro novo sem id: delega a `salvarCadastroEstacionamento` (POST completo).
   */
  salvarDadosBancarios(): void {
    if (!this.podePersistirEstacionamento) return;
    if (this.salvandoDadosBancarios || this.salvando) return;
    if (this.bankTabInvalid) {
      this.form.get('titularRazaoSocial')?.markAsTouched();
      this.form.get('titularCnpj')?.markAsTouched();
      this.toast.warning('Verifique os dados do titular da conta.');
      return;
    }
    if (this.id == null || this.id <= 0) {
      this.salvarCadastroEstacionamento(true);
      return;
    }
    if (this.form.get('titularMesmoResponsavel')?.value) {
      this.syncTitularFromPessoa();
    }
    const raw = this.form.getRawValue() as FormValue;
    const chavePix = String(raw.chavePix ?? '').trim();
    const tipoChave = Number(raw.tipoChave ?? 0);
    if (chavePix && (!Number.isFinite(tipoChave) || tipoChave < 1 || tipoChave > 5)) {
      this.form.get('tipoChave')?.markAsTouched();
      this.toast.warning('Selecione o tipo da chave PIX.');
      return;
    }
    if (!chavePix && Number.isFinite(tipoChave) && tipoChave >= 1 && tipoChave <= 5) {
      this.form.get('chavePix')?.markAsTouched();
      this.toast.warning('Informe a chave PIX quando o tipo estiver selecionado.');
      return;
    }
    void this.lerContratoBase64()
      .then(async (contrato) => {
        if (this.salvandoDadosBancarios || this.salvando) return;
        await this.preencherGeolocalizacaoPeloEndereco();
        const atualizado = this.form.getRawValue() as FormValue;
        this.enviarDadosBancarios(atualizado, contrato);
      })
      .catch(() => {
        this.toast.error('Não foi possível ler o PDF do contrato.');
        this.cdr.markForCheck();
      });
  }

  private enviarDadosBancarios(raw: FormValue, contratoBase64: string | null): void {
    const payload = montarPayloadSalvarAbaDadosBancarios(
      raw,
      this.loadedEnderecos,
      this.payloadMerge,
      this.id!,
      contratoBase64
    );
    const contaPayloadRaw = payload['contaBancaria'] as unknown;
    const primeiraConta = Array.isArray(contaPayloadRaw)
      ? contaPayloadRaw[0]
      : contaPayloadRaw;
    if (!contaBancariaRegistroComDadosRelevantes(primeiraConta)) {
      this.toast.warning('Preencha ao menos um campo de dados bancários.');
      return;
    }
    if (isDevMode()) {
      console.log('[Estacionamento] PUT dados bancários — payload completo', payload);
    }
    this.salvandoDadosBancarios = true;
    this.erro = null;
    this.errosCamposSalvar = [];
    this.EstacionamentoService.alterar(payload)
      .pipe(
        switchMap(() => this.EstacionamentoService.obterPorIdDetalhado(this.id!, this.resolverCodExportacaoConsulta())),
        finalize(() => {
          this.salvandoDadosBancarios = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: ({ dto, raw }) => {
          if (isDevMode()) {
            console.log('[Estacionamento] GET após PUT — contaBancaria', extrairContaBancariaDaRespostaApi(raw));
          }
          const lista = extrairContaBancariaDaRespostaApi(raw);
          const primeira = lista[0];
          const persistiu =
            lista.length > 0 && contaBancariaRegistroComDadosRelevantes(primeira);
          if (!dto || !persistiu) {
            this.toast.error(
              'Dados enviados, mas não foram persistidos. Verifique o payload de contaBancaria.'
            );
            return;
          }
          this.payloadMerge = dto.payloadMerge ?? null;
          this.aplicarDadosBancariosDoDto(dto);
          this.atualizarFlagsTitularDoDto(dto);
          this.toast.success('Dados bancários salvos com sucesso.');
        },
        error: (err: unknown) => {
          const status = this.extractApiError(err)?.status;
          const fallback =
            status === 400
              ? 'Não foi possível salvar. Verifique os dados bancários.'
              : status === 0
                ? 'Sem conexão com o servidor.'
                : 'Não foi possível salvar os dados bancários. Tente novamente.';
          const msg = this.extractApiMessage(err, fallback);
          const fieldErrors = this.extractApiFieldErrors(err);
          this.erro = msg;
          this.errosCamposSalvar = fieldErrors;
          this.toast.error(fieldErrors.length > 0 ? `${msg} ${fieldErrors[0]}` : msg);
        }
      });
  }

  private aplicarDadosBancariosDoDto(dto: EstacionamentoFormValue): void {
    const trim = (s: string | null | undefined) => (s == null ? '' : String(s).trim());
    this.form.patchValue({
      banco: trim(dto.banco),
      ...this.parseAgenciaContaDoDto(trim(dto.agencia ?? ''), trim(dto.conta ?? '')),
      tipoConta: trim(dto.tipoConta),
      tipoChave: dto.tipoChave ?? null,
      chavePix: formatChavePix(trim(dto.chavePix), dto.tipoChave ?? null),
      contaBancariaId: dto.contaBancariaId ?? null,
      titularRazaoSocial: trim(dto.titularRazaoSocial ?? ''),
      titularCnpj: trim(dto.titularCnpj ?? '')
    });
    this.bancoFiltro = this.form.get('banco')?.value ?? '';
    const tipoContaVal = this.form.get('tipoConta')?.value ?? '';
    const tipoContaOp = this.tipoContaOpcoes.find((o) => o.value === tipoContaVal);
    this.tipoContaFiltro = tipoContaOp ? tipoContaOp.label : '';
  }

  private atualizarFlagsTitularDoDto(dto: EstacionamentoFormValue): void {
    const trim = (s: string | null | undefined) => (s == null ? '' : String(s).trim());
    const titularDto = trim(dto.titularRazaoSocial ?? '');
    const titularCnpjDto = trim(dto.titularCnpj ?? '');
    const pessoaRazao = trim(dto.pessoa.nomeRazaoSocial ?? '');
    const pessoaCnpj = String(dto.pessoa.cnpj ?? (dto.pessoa as { documento?: string }).documento ?? '').replace(/\D/g, '');
    const titularCnpjDigits = titularCnpjDto.replace(/\D/g, '');
    const titularDiferente = Boolean(
      titularDto &&
      ((titularDto.toLowerCase() !== pessoaRazao.toLowerCase()) || (titularCnpjDigits && titularCnpjDigits !== pessoaCnpj))
    );
    if (titularDiferente) {
      this.form.patchValue({ titularMesmoResponsavel: false }, { emitEvent: false });
      this.atualizarValidadoresTitular(false);
    } else {
      this.form.patchValue({ titularMesmoResponsavel: true }, { emitEvent: false });
      this.syncTitularFromPessoa();
      this.atualizarValidadoresTitular(true);
    }
  }

  private atualizarValidadoresCnpj(): void {
    const doc = this.form.get('pessoa.cnpj');
    doc?.clearValidators();
    doc?.addValidators([Validators.required, documentoValidator(2 as TipoPessoa)]); // CNPJ
    doc?.updateValueAndValidity();
  }

  carregarEstacionamentoPorId(): void {
    if (this.id == null) return;
    this.loading = true;
    this.erro = null;
    this.EstacionamentoService.obterPorId(this.id, this.resolverCodExportacaoConsulta()).subscribe({
      next: (dto) => {
        this.ngZone.run(() => {
          if (dto) {
            this.payloadMerge = dto.payloadMerge ?? null;
            this.loadedEnderecos = (dto.enderecos ?? []).map((e) => ({ ...e })) as Record<string, unknown>[];
            this.preencherEnderecosDoDto((dto.enderecos ?? []) as unknown as Record<string, unknown>[]);
            const trim = (s: string | null | undefined) => (s == null ? '' : String(s).trim());
            const cpfRaw = (dto.responsavelLegalCpf ?? '').replace(/\D/g, '');
            const telRaw = (dto.contatoTelefone ?? '').replace(/\D/g, '');
            const tamanhoNum = dto.tamanho != null && dto.tamanho !== '' ? Number(dto.tamanho) : null;
            const emailRespDto = trim(dto.responsavelLegalEmail ?? '');
            this.form.patchValue({
              id: dto.id,
              pessoaId: dto.pessoaId,
              responsavelLegalNome: dto.responsavelLegalNome,
              responsavelLegalCpf: cpfRaw.length === 11 ? formatCpf(cpfRaw) : trim(dto.responsavelLegalCpf),
              responsavelLegalEmail: emailRespDto || trim(dto.pessoa.email),
              contatoTelefone: telRaw.length >= 10 ? formatTelefone(telRaw) : trim(dto.contatoTelefone),
              capacidadeVeiculos: dto.capacidadeVeiculos,
              capacidadeVeiculosLimpeza: dto.capacidadeVeiculosLimpeza,
              tamanho: tamanhoNum,
              possuiSeguranca: dto.possuiSeguranca,
              possuiBanheiro: dto.possuiBanheiro,
              horarioAbertura: horaFormulario(dto.horarioAbertura),
              horarioFechamento: horaFormulario(dto.horarioFechamento),
              diasFuncionamento: dto.diasFuncionamento ?? '',
              observacao: dto.observacao ?? '',
              tipoTaxaMensalidade: dto.tipoTaxaMensalidade,
              taxaPercentual: dto.taxaPercentual,
              mensalidadeValor: dto.mensalidadeValor,
              latitude: dto.latitude ?? null,
              longitude: dto.longitude ?? null,
              codExportacao: dto.codExportacao?.trim() || this.gerarCodExportacaoGuid(),
              isolationMode: dto.isolationMode ?? 1,
              bancoDadosConexaoId: dto.bancoDadosConexaoId ?? null,
              ativoTenant: dto.ativoTenant !== false,
              tipoTarifaAvulsa: dto.tipoTarifaAvulsa ?? null,
              valorAvulso: dto.valorAvulso ?? null,
              minutosToleranciaPermanencia: dto.minutosToleranciaPermanencia ?? null,
            });
            this.preservarCodExportacaoNaRota(dto.codExportacao);
            this.aplicarRegrasMultiTenantAdmin();
            this.fotoItems = [];
            this.carregarFotos();
            const emailPessoaCarregado = trim(dto.pessoa.email);
            this.form.get('pessoa')?.patchValue({
              id: dto.pessoa.id,
              tipoPessoa: dto.pessoa.tipoPessoa ?? 2,
              nomeRazaoSocial: trim(dto.pessoa.nomeRazaoSocial),
              nomeFantasia: trim(dto.pessoa.nomeFantasia),
              email: emailRespDto || emailPessoaCarregado,
              ativo: dto.pessoa.ativo ?? true,
              cnpj: (dto.pessoa.cnpj ?? (dto.pessoa as { documento?: string }).documento ?? '').replace(/\s/g, '')
            });
            this.aplicarDadosBancariosDoDto(dto);
            this.atualizarFlagsTitularDoDto(dto);
            const doc = this.form.get('pessoa.cnpj')?.value;
            if (doc != null && String(doc).replace(/\D/g, '').length === 14) {
              this.form.get('pessoa')?.patchValue({ cnpj: formatCnpjDigits(String(doc)) });
            }
            this.atualizarValidadoresCnpj();
            if (dto.capacidadeVeiculos != null || dto.tamanho || dto.tipoTaxaMensalidade ||
                dto.possuiSeguranca || dto.possuiBanheiro || dto.latitude != null || dto.longitude != null) {
              this.complementaresOpen = true;
            }
            this.preencherContatosComplementaresDoDto(dto);
            const hasContato = dto.responsavelLegalNome || dto.responsavelLegalCpf || dto.contatoTelefone ||
              dto.responsavelLegalEmail || (this.contatosComplementaresArray.length > 0);
            if (hasContato) {
              this.contatosOpen = true;
            }
            if (this.form.invalid && this.podePersistirEstacionamento) {
              this.form.markAllAsTouched();
            }
            this.aplicarSomenteLeituraEstacionamento();
          } else {
            this.erro = 'Registro não encontrado.';
          }
          this.loading = false;
          this.cdr.markForCheck();
        });
      },
      error: () => {
        this.ngZone.run(() => {
          this.erro = 'Erro ao carregar os dados.';
          this.loading = false;
          this.cdr.markForCheck();
        });
      }
    });
  }

  /** Enter no formulário: na aba Dados Bancários dispara o salvamento exclusivo da conta. */
  onFormSubmit(event: Event): void {
    event.preventDefault();
    if (this.currentStep === 2) {
      this.salvarDadosBancarios();
    }
  }

  /**
   * Salva o Estacionamento (gravar ou alterar conforme id).
   * @param stayOnPage se true, não navega para a lista; atualiza id/rota quando for criação (para Fotos usarem o id do backend).
   */
  onSubmit(stayOnPage = false): void {
    this.salvarCadastroEstacionamento(stayOnPage);
  }

  /** Salvar do cabeçalho do layout (mesma lógica dos botões do rodapé por etapa). */
  private executarSalvarDoCabecalho(): void {
    if (this.loading) return;
    if (this.currentStep === 1) {
      this.onSubmit(true);
    } else if (this.currentStep === 2) {
      this.salvarDadosBancarios();
    }
  }

  /**
   * POST /api/Estacionamento (novo) ou PUT completo (edição), com merge do GET quando existir.
   * Configuração Valores vai no mesmo payload (`configuracaoValores`).
   */
  private salvarCadastroEstacionamento(stayOnPage = false): void {
    if (!this.podePersistirEstacionamento) return;
    if (this.salvando) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      if (stayOnPage) {
        this.toast.warning('Preencha os dados obrigatórios do cadastro antes de adicionar fotos.');
      }
      return;
    }
    const erroConfig = this.validarConfiguracaoValoresForm();
    if (erroConfig) {
      this.toast.warning(erroConfig);
      this.cdr.markForCheck();
      return;
    }
    if (this.isAdmin) {
      const conexaoId = Number(this.form.getRawValue()?.bancoDadosConexaoId ?? 0);
      if (!Number.isFinite(conexaoId) || conexaoId <= 0) {
        this.toast.warning('Selecione o perfil de conexão (BancoDados) antes de salvar.');
        this.cdr.markForCheck();
        return;
      }
    }
    const errosMinimosCriacao = this.validarCamposMinimosCriacao();
    if (errosMinimosCriacao.length > 0) {
      this.erro = 'Preencha os campos obrigatórios para criar o estacionamento.';
      this.errosCamposSalvar = errosMinimosCriacao;
      this.contatosOpen = true;
      this.complementaresOpen = true;
      this.toast.warning(errosMinimosCriacao[0]);
      this.cdr.markForCheck();
      return;
    }
    this.salvando = true;
    this.erro = null;
    this.errosCamposSalvar = [];
    void this.lerContratoBase64()
      .then(async (contrato) => {
        await this.preencherGeolocalizacaoPeloEndereco();
        this.enviarCadastroEstacionamento(stayOnPage, contrato);
      })
      .catch(() => {
        this.salvando = false;
        this.toast.error('Não foi possível ler o PDF do contrato.');
        this.cdr.markForCheck();
      });
  }

  private enviarCadastroEstacionamento(stayOnPage: boolean, contratoBase64: string | null): void {
    // Fotos são gerenciadas apenas pelos endpoints BuscarFotos / UploadFotos / DeletarFotos (Azure); não enviamos no payload Gravar/Alterar.
    const raw = this.form.getRawValue() as FormValue;
    const dto = formValueToEstacionamentoPayload(
      raw,
      this.loadedEnderecos,
      [],
      this.payloadMerge,
      contratoBase64
    );
    const eraCriacao = this.id == null;
    const request$ = this.id
      ? this.EstacionamentoService.alterar(dto)
      : this.EstacionamentoService.gravar(dto);
    request$.subscribe({
      next: (res) => {
        this.salvando = false;
        const criacaoComSucesso = eraCriacao && res?.id != null;
        if (stayOnPage) {
          if (criacaoComSucesso && res?.id != null) {
            this.id = res.id;
            this.form.patchValue({ id: res.id }, { emitEvent: false });
            this.router.navigate(['/app/cadastro/estacionamento/editar', res.id], {
              replaceUrl: true,
              queryParams: this.resolverCodExportacaoConsulta()
                ? { codExportacao: this.resolverCodExportacaoConsulta() }
                : {},
            });
            this.carregarEstacionamentoPorId();
            this.toast.success('Cadastro salvo.');
          } else {
            const idAtual = this.id ?? res?.id ?? null;
            if (!idAtual) {
              this.toast.success('Alterações salvas.');
              return;
            }
            this.EstacionamentoService.obterPorIdDetalhado(idAtual, this.resolverCodExportacaoConsulta()).subscribe({
              next: ({ dto: persisted }) => {
                this.payloadMerge = persisted?.payloadMerge ?? null;
                this.carregarEstacionamentoPorId();
                if (!persisted) {
                  this.toast.success('Alterações salvas.');
                  return;
                }
                const divergencias = this.validarPersistenciaCadastro(raw, persisted);
                if (divergencias.length > 0) {
                  this.toast.warning(`Backend não persistiu: ${divergencias.join(', ')}.`);
                  if (isDevMode()) {
                    console.warn('[Estacionamento] Divergências após salvar cadastro', { divergencias, enviado: dto, retornado: persisted });
                  }
                } else {
                  this.toast.success('Alterações salvas.');
                }
              },
              error: () => {
                this.toast.success('Alterações salvas.');
              }
            });
          }
        } else {
          this.toast.success(eraCriacao ? 'Estacionamento criado com sucesso.' : 'Estacionamento atualizado com sucesso.');
          this.router.navigate(['/app/cadastro/estacionamento']);
        }
      },
      error: (err: unknown) => {
        const msg = this.extractApiMessage(err, 'Erro ao salvar. Tente novamente.');
        const fieldErrors = this.extractApiFieldErrors(err);
        this.erro = msg;
        this.errosCamposSalvar = fieldErrors;
        this.salvando = false;
        this.toast.error(fieldErrors.length > 0 ? `${msg} ${fieldErrors[0]}` : msg);
      }
    });
  }

  private validarConfiguracaoValoresForm(): string | null {
    if (!this.isAdmin) return null;
    const tipo = this.form.get('tipoTarifaAvulsa')?.value as TipoTarifaAvulsa | null;
    const valorRaw = this.form.get('valorAvulso')?.value;
    const valor =
      valorRaw === null || valorRaw === undefined || valorRaw === ''
        ? null
        : Number(valorRaw);
    const tolRaw = this.form.get('minutosToleranciaPermanencia')?.value;
    const tolerancia =
      tolRaw === null || tolRaw === undefined || tolRaw === ''
        ? null
        : Number(tolRaw);

    if (tipo != null && (valor == null || !Number.isFinite(valor))) {
      return 'Informe o valor da tarifa avulsa quando o tipo (hora/diária) estiver definido.';
    }
    if ((tipo == null || tipo === undefined) && valor != null && Number.isFinite(valor)) {
      return 'Selecione se a cobrança avulsa é por hora ou diária.';
    }
    if (valor != null && Number.isFinite(valor) && valor < 0) {
      return 'Valor avulso não pode ser negativo.';
    }
    if (tolerancia != null && Number.isFinite(tolerancia) && (tolerancia < 0 || tolerancia > 1440)) {
      return 'Tolerância deve estar entre 0 e 1440 minutos.';
    }
    return null;
  }

  private extractApiError(err: unknown): ApiError | null {
    if (!err || typeof err !== 'object') return null;
    if (!('message' in err)) return null;
    return err as ApiError;
  }

  private extractApiMessage(err: unknown, fallback: string): string {
    const api = this.extractApiError(err);
    const msg = api?.message;
    return typeof msg === 'string' && msg.trim() ? msg.trim() : fallback;
  }

  private extractApiFieldErrors(err: unknown): string[] {
    const api = this.extractApiError(err);
    const fieldErrors = api?.fieldErrors;
    if (!fieldErrors) return [];
    const out: string[] = [];
    for (const [field, msgs] of Object.entries(fieldErrors)) {
      for (const m of msgs ?? []) {
        const text = String(m ?? '').trim();
        if (!text) continue;
        out.push(`${field}: ${text}`);
      }
    }
    return out;
  }

  /**
   * Compara campos-chave enviados no cadastro com o retorno do GET pós-salvar.
   * Se houver divergência, muito provável que o backend não tenha persistido.
   */
  private validarPersistenciaCadastro(enviado: FormValue, retornado: EstacionamentoFormValue): string[] {
    const diffs: string[] = [];
    const trim = (v: unknown) => String(v ?? '').trim();
    const onlyDigits = (v: unknown) => String(v ?? '').replace(/\D/g, '');

    const envFantasia = trim(enviado.pessoa?.nomeFantasia);
    const retFantasia = trim(retornado.pessoa?.nomeFantasia);
    const retDescricao = trim(retornado.descricao);
    // O backend pode refletir o nome fantasia em `descricao` (raiz) antes/atualizar sem espelhar em `pessoa.nomeFantasia`.
    if (envFantasia !== retFantasia && envFantasia !== retDescricao) {
      diffs.push('nome fantasia');
    }
    if (trim(enviado.pessoa?.nomeRazaoSocial) !== trim(retornado.pessoa?.nomeRazaoSocial)) {
      diffs.push('razão social');
    }
    if (onlyDigits(enviado.pessoa?.cnpj) !== onlyDigits(retornado.pessoa?.cnpj)) {
      diffs.push('cnpj');
    }
    if (Boolean(enviado.pessoa?.ativo) !== Boolean(retornado.pessoa?.ativo)) {
      diffs.push('status');
    }
    if (trim(enviado.responsavelLegalNome) !== trim(retornado.responsavelLegalNome)) {
      diffs.push('nome completo');
    }
    if (onlyDigits(enviado.responsavelLegalCpf) !== onlyDigits(retornado.responsavelLegalCpf)) {
      diffs.push('cpf');
    }
    const envEmail = trim(enviado.responsavelLegalEmail).toLowerCase();
    const retEmail = (trim(retornado.responsavelLegalEmail) || trim(retornado.pessoa?.email)).toLowerCase();
    if (envEmail !== retEmail) {
      diffs.push('email');
    }
    if (onlyDigits(enviado.contatoTelefone) !== onlyDigits(retornado.contatoTelefone)) {
      diffs.push('telefone');
    }
    if (Number(enviado.capacidadeVeiculos ?? 0) !== Number(retornado.capacidadeVeiculos ?? 0)) {
      diffs.push('capacidade');
    }
    if (trim(enviado.tamanho) !== trim(retornado.tamanho)) {
      diffs.push('tamanho');
    }
    return diffs;
  }

  private validarCamposMinimosCriacao(): string[] {
    if (this.id != null && this.id > 0) return [];
    const erros: string[] = [];
    const responsavelNome = String(this.form.get('responsavelLegalNome')?.value ?? '').trim();
    const responsavelCpf = String(this.form.get('responsavelLegalCpf')?.value ?? '')
      .replace(/\D/g, '')
      .trim();
    const responsavelEmail = String(this.form.get('responsavelLegalEmail')?.value ?? '').trim();
    const responsavelTel = String(this.form.get('contatoTelefone')?.value ?? '').replace(/\D/g, '').trim();
    if (!responsavelNome) erros.push('Nome completo do responsável é obrigatório.');
    if (!responsavelCpf) erros.push('CPF do responsável é obrigatório.');
    if (!responsavelEmail) erros.push('E-mail do responsável é obrigatório.');
    if (responsavelTel.length < 10) erros.push('Telefone do responsável é obrigatório (mín. 10 dígitos).');

    if (this.enderecosArray.length === 0) {
      erros.push('Adicione ao menos um endereço principal.');
      return erros;
    }

    const principal =
      (this.enderecosArray.controls.find(
        (ctrl) => Boolean((ctrl as FormGroup).get('principal')?.value)
      ) as FormGroup | undefined) ?? (this.enderecosArray.at(0) as FormGroup);

    const getValue = (key: string) => String(principal.get(key)?.value ?? '').trim();
    if (!getValue('cep')) erros.push('CEP do endereço principal é obrigatório.');
    if (!getValue('logradouro')) erros.push('Logradouro do endereço principal é obrigatório.');
    if (!getValue('numero')) erros.push('Número do endereço principal é obrigatório.');
    if (!getValue('bairro')) erros.push('Bairro do endereço principal é obrigatório.');
    if (!getValue('cidade')) erros.push('Cidade do endereço principal é obrigatória.');
    if (!getValue('estado')) erros.push('Estado do endereço principal é obrigatório.');
    return erros;
  }

  /**
   * Carrega fotos do backend (GET BuscarFotos). Chamado após obterPorId e após upload/delete.
   */
  carregarFotos(): void {
    if (this.id == null || !Number.isFinite(this.id)) return;
    this.fotoLoading = true;
    this.fotoError = null;
    this.fotosService.buscarFotos(this.id, this.resolverCodExportacaoConsulta()).subscribe({
      next: (items) => {
        this.ngZone.run(() => {
          this.fotoItems = items;
          this.fotoLoading = false;
          this.cdr.markForCheck();
        });
      },
      error: () => {
        this.ngZone.run(() => {
          this.fotoError = 'Não foi possível carregar as fotos. Abra a aba de novo para tentar outra vez.';
          this.fotoLoading = false;
          this.cdr.markForCheck();
        });
      }
    });
  }

  cancelar(): void {
    this.stepService.reset();
    this.router.navigate(['/app/cadastro/estacionamento']);
  }

  proximoStep(): void {
    this.stepService.nextStep();
  }

  stepAnterior(): void {
    this.stepService.previousStep();
  }

  onFotoChange(event: Event): void {
    this.fotoError = null;
    const input = event.target as HTMLInputElement;
    const fileList = input.files;
    const files = fileList ? Array.from(fileList) : [];
    input.value = '';
    if (!files.length) return;
    this.uploadarArquivosFotos(files);
  }

  onFotoDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.fotoDragOver = false;
    this.fotoError = null;
    const files = event.dataTransfer?.files;
    if (!files?.length) return;
    this.uploadarArquivosFotos(Array.from(files));
  }

  onFotoDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.fotoItems.length < MAX_FOTOS) this.fotoDragOver = true;
  }

  onFotoDragLeave(): void {
    this.fotoDragOver = false;
  }

  /** Reduz cada foto no navegador e envia de uma vez. */
  private async uploadarArquivosFotos(files: File[]): Promise<void> {
    if (!this.podeEnviarFoto || this.fotoUploading) return;
    const id = this.id;
    if (id == null || !Number.isFinite(id)) {
      this.toast.warning('Salve o cadastro antes de adicionar fotos.');
      return;
    }
    const vagas = Math.max(0, MAX_FOTOS - this.fotoItems.length);
    const avisos: string[] = [];
    if (files.length > vagas) avisos.push(`Máximo de ${MAX_FOTOS} fotos. As demais foram ignoradas.`);

    this.fotoUploading = true;
    this.fotoError = null;
    this.cdr.markForCheck();
    try {
      const reduzidas: File[] = [];
      for (const file of files.slice(0, vagas)) {
        try {
          reduzidas.push(await reduzirFoto(file, 'Estacionamento'));
        } catch (e) {
          avisos.push((e as Error).message);
        }
      }
      if (reduzidas.length > 0) {
        await firstValueFrom(this.fotosService.uploadFotos(id, reduzidas, this.resolverCodExportacaoConsulta()));
        this.toast.success(reduzidas.length === 1 ? 'Foto enviada.' : 'Fotos enviadas.');
        this.carregarFotos();
      }
    } catch (e) {
      avisos.push(mensagemErroApi(e, 'Não foi possível enviar as fotos. Tente de novo.'));
    } finally {
      this.fotoUploading = false;
      this.fotoError = avisos.join(' ') || null;
      this.cdr.markForCheck();
    }
  }

  removerFoto(index: number): void {
    if (!this.podeRemoverFoto) return;
    const item = this.fotoItems[index];
    if (!item) return;
    if (item.file && item.url.startsWith('blob:')) {
      URL.revokeObjectURL(item.url);
      this.fotoItems.splice(index, 1);
      this.fotoError = null;
      this.cdr.markForCheck();
      return;
    }
    if (item.id == null || !Number.isFinite(item.id)) {
      this.toast.warning('Esta foto não pode ser removida pelo backend (sem id).');
      return;
    }
    abrirConfirmacaoCadastro(this.dialog, {
      titulo: "Remover foto",
      mensagem: 'Remover esta foto?',
      confirmLabel: "Remover",
    }).subscribe((ok) => {
      if (ok) this.removerFotoConfirmada(item.id as number);
    });
  }

  private removerFotoConfirmada(fotoId: number): void {
    this.fotoDeleting = true;
    this.fotosService.deletarFoto(fotoId).subscribe({
      next: () => {
        this.ngZone.run(() => {
          this.fotoDeleting = false;
          this.toast.success('Foto removida.');
          this.carregarFotos();
          this.cdr.markForCheck();
        });
      },
      error: (e: unknown) => {
        this.ngZone.run(() => {
          this.fotoDeleting = false;
          this.toast.error(mensagemErroApi(e, 'Não foi possível remover a foto.'));
          this.cdr.markForCheck();
        });
      }
    });
  }

  definirFotoPrincipal(index: number): void {
    const item = this.fotoItems[index];
    if (!this.podeDefinirFotoPrincipal || item?.id == null || item.principal || this.fotoDeleting) return;
    this.fotosService.definirPrincipal(item.id).subscribe({
      next: () => {
        this.toast.success('Foto principal definida.');
        this.carregarFotos();
      },
      error: (e: unknown) => {
        this.toast.error(mensagemErroApi(e, 'Não foi possível definir a foto principal.'));
        this.cdr.markForCheck();
      },
    });
  }

  abrirFotoAmpliada(url: string): void {
    this.fotoAmpliadaUrl = url;
  }

  fecharFotoAmpliada(): void {
    this.fotoAmpliadaUrl = null;
  }

  get maxFotos(): number {
    return MAX_FOTOS;
  }

  readonly maxContatosComplementares = MAX_CONTATOS_COMPLEMENTARES;

  get enderecosArray(): FormArray {
    return this.form.get('enderecos') as FormArray;
  }

  private criarGrupoEndereco(valor?: Record<string, unknown>): FormGroup {
    const v = valor ?? {};
    return this.fb.group({
      principal: [v['principal'] ?? false],
      tipoEndereco: [v['tipoEndereco'] ?? 1],
      cep: [v['cep'] ?? ''],
      logradouro: [v['logradouro'] ?? ''],
      numero: [v['numero'] ?? ''],
      complemento: [v['complemento'] ?? ''],
      bairro: [v['bairro'] ?? ''],
      cidade: [v['cidade'] ?? ''],
      estado: [v['estado'] ?? '']
    });
  }

  adicionarEndereco(): void {
    this.enderecosArray.push(this.criarGrupoEndereco());
  }

  removerEndereco(index: number): void {
    this.enderecosArray.removeAt(index);
  }

  /** Busca endereço pelo CEP (ViaCEP) e preenche logradouro, bairro, cidade, estado no bloco. */
  onCepBlur(index: number): void {
    const group = this.enderecosArray.at(index) as FormGroup;
    const cep = group.get('cep')?.value ?? '';
    if ((cep ?? '').replace(/\D/g, '').length !== 8) return;
    this.viacep.buscarPorCep(cep).subscribe((endereco) => {
      if (endereco) {
        group.patchValue({
          logradouro: endereco.logradouro,
          bairro: endereco.bairro,
          cidade: endereco.cidade,
          estado: endereco.estado
        });
      } else {
        this.toast.warning('CEP não encontrado.');
      }
    });
  }

  /** Preenche o FormArray de endereços a partir do DTO (edição). */
  private preencherEnderecosDoDto(lista: Record<string, unknown>[]): void {
    const arr = this.enderecosArray;
    while (arr.length) arr.removeAt(0);
    lista.forEach((e) => arr.push(this.criarGrupoEndereco(e)));
  }

  readonly bancosBrasil = BANCOS_BRASIL;
  readonly bancoToOption = bancoToOption;
  /** Texto para filtrar a lista de bancos no combobox. */
  bancoFiltro = '';
  bancoDropdownOpen = false;

  get bancosFiltrados(): typeof BANCOS_BRASIL {
    const t = (this.bancoFiltro ?? '').trim().toLowerCase();
    if (!t) return this.bancosBrasil;
    return this.bancosBrasil.filter(
      (b) =>
        b.codigo.toLowerCase().includes(t) ||
        b.nome.toLowerCase().includes(t) ||
        bancoToOption(b).toLowerCase().includes(t)
    );
  }

  get bancoDisplay(): string {
    return this.bancoDropdownOpen ? this.bancoFiltro : (this.form.get('banco')?.value ?? '');
  }

  onBancoFocus(): void {
    this.bancoDropdownOpen = true;
    this.bancoFiltro = this.form.get('banco')?.value ?? '';
  }

  toggleBancoDropdown(event: Event): void {
    event.preventDefault();
    this.bancoDropdownOpen = !this.bancoDropdownOpen;
  }

  onBancoInput(event: Event): void {
    this.bancoFiltro = (event.target as HTMLInputElement).value;
    this.bancoDropdownOpen = true;
  }

  onBancoBlur(): void {
    setTimeout(() => {
      this.bancoDropdownOpen = false;
      this.bancoFiltro = this.form.get('banco')?.value ?? '';
    }, 200);
  }

  selecionarBanco(option: string): void {
    this.form.patchValue({ banco: option });
    this.bancoFiltro = option;
    this.bancoDropdownOpen = false;
  }

  // --- Tipo de conta (combobox) ---
  readonly tipoContaOpcoes: { value: 'corrente' | 'poupanca'; label: string }[] = [
    { value: 'corrente', label: 'Corrente' },
    { value: 'poupanca', label: 'Poupança' }
  ];
  tipoContaDropdownOpen = false;
  tipoContaFiltro = '';

  get tipoContaFiltrados(): { value: 'corrente' | 'poupanca'; label: string }[] {
    const t = (this.tipoContaFiltro ?? '').trim().toLowerCase();
    if (!t) return this.tipoContaOpcoes;
    return this.tipoContaOpcoes.filter((o) => o.label.toLowerCase().includes(t));
  }

  get tipoContaDisplay(): string {
    if (this.tipoContaDropdownOpen) return this.tipoContaFiltro;
    const val = this.form.get('tipoConta')?.value ?? '';
    const op = this.tipoContaOpcoes.find((o) => o.value === val);
    return op ? op.label : '';
  }

  onTipoContaFocus(): void {
    this.tipoContaDropdownOpen = true;
    const val = this.form.get('tipoConta')?.value ?? '';
    const op = this.tipoContaOpcoes.find((o) => o.value === val);
    this.tipoContaFiltro = op ? op.label : '';
  }

  onTipoContaInput(event: Event): void {
    this.tipoContaFiltro = (event.target as HTMLInputElement).value;
    this.tipoContaDropdownOpen = true;
  }

  onTipoContaBlur(): void {
    setTimeout(() => {
      this.tipoContaDropdownOpen = false;
      const val = this.form.get('tipoConta')?.value ?? '';
      const op = this.tipoContaOpcoes.find((o) => o.value === val);
      this.tipoContaFiltro = op ? op.label : '';
    }, 200);
  }

  toggleTipoContaDropdown(event: Event): void {
    event.preventDefault();
    this.tipoContaDropdownOpen = !this.tipoContaDropdownOpen;
  }

  selecionarTipoConta(value: 'corrente' | 'poupanca'): void {
    this.form.patchValue({ tipoConta: value });
    const op = this.tipoContaOpcoes.find((o) => o.value === value);
    this.tipoContaFiltro = op ? op.label : '';
    this.tipoContaDropdownOpen = false;
  }

  /**
   * Parse agência no formato "1216-0" ou "12160" (último char = dígito).
   * Retorna { numero, digito } para preencher os campos do form.
   */
  parseAgencia(valor: string): { numero: string; digito: string } {
    const v = (valor ?? '').trim();
    if (!v) return { numero: '', digito: '' };
    if (v.includes('-')) {
      const [numero, digito] = v.split('-');
      return { numero: (numero ?? '').replace(/\D/g, ''), digito: (digito ?? '').replace(/\D/g, '').slice(0, 1) };
    }
    const digits = v.replace(/\D/g, '');
    if (digits.length <= 1) return { numero: digits, digito: '' };
    return { numero: digits.slice(0, -1), digito: digits.slice(-1) };
  }

  /**
   * Parse conta no mesmo padrão: "12345-6" ou "123456" (último char = dígito).
   */
  parseConta(valor: string): { numero: string; digito: string } {
    const v = (valor ?? '').trim();
    if (!v) return { numero: '', digito: '' };
    if (v.includes('-')) {
      const [numero, digito] = v.split('-');
      return { numero: (numero ?? '').replace(/\D/g, ''), digito: (digito ?? '').replace(/\D/g, '').slice(0, 1) };
    }
    const digits = v.replace(/\D/g, '');
    if (digits.length <= 1) return { numero: digits, digito: '' };
    return { numero: digits.slice(0, -1), digito: digits.slice(-1) };
  }

  /** Preenche agenciaNumero, agenciaDigito, contaNumero, contaDigito a partir dos valores únicos do backend. */
  private parseAgenciaContaDoDto(agencia: string, conta: string): {
    agenciaNumero: string;
    agenciaDigito: string;
    contaNumero: string;
    contaDigito: string;
  } {
    const a = this.parseAgencia(agencia);
    const c = this.parseConta(conta);
    return {
      agenciaNumero: a.numero,
      agenciaDigito: a.digito,
      contaNumero: c.numero,
      contaDigito: c.digito
    };
  }

  /** Restringe o input a apenas dígitos (0-9). Dígito: 1 char. Chamar no (input). */
  apenasDigitosInput(controlName: 'agenciaNumero' | 'agenciaDigito' | 'contaNumero' | 'contaDigito', event: Event): void {
    const el = event.target as HTMLInputElement;
    const ctrl = this.form.get(controlName);
    if (!ctrl) return;
    const maxLen = controlName === 'agenciaDigito' || controlName === 'contaDigito' ? 1 : 20;
    const next = (el.value ?? '').replace(/\D/g, '').slice(0, maxLen);
    if (next !== el.value) {
      ctrl.setValue(next, { emitEvent: false });
      el.value = next;
    }
  }

  toggleComplementares(): void {
    this.complementaresOpen = !this.complementaresOpen;
  }

  toggleContatos(): void {
    this.contatosOpen = !this.contatosOpen;
  }

  get contatosComplementaresArray(): FormArray {
    return this.form.get('contatosComplementares') as FormArray;
  }

  get podeAdicionarContatoComplementar(): boolean {
    return this.contatosComplementaresArray.length < MAX_CONTATOS_COMPLEMENTARES;
  }

  private criarGrupoContatoComplementar(valor?: {
    nome?: string;
    cpf?: string;
    telefone?: string;
    email?: string;
  }): FormGroup {
    return this.fb.group({
      nome: [valor?.nome ?? ''],
      cpf: [valor?.cpf ?? ''],
      telefone: [valor?.telefone ?? ''],
      email: [valor?.email ?? '', [Validators.email]]
    });
  }

  adicionarContatoComplementar(): void {
    if (!this.podeAdicionarContatoComplementar) return;
    this.contatosComplementaresArray.push(this.criarGrupoContatoComplementar());
  }

  removerContatoComplementar(index: number): void {
    this.contatosComplementaresArray.removeAt(index);
  }

  /** Preenche o FormArray de contatos complementares a partir do DTO (edição). */
  private preencherContatosComplementaresDoDto(dto: import('../../services/estacionamento.service').EstacionamentoFormValue): void {
    const arr = this.contatosComplementaresArray;
    while (arr.length) arr.removeAt(0);
    const d = dto as unknown as Record<string, unknown>;
    const nome = d['contatoComplementarNome'] as string | undefined;
    const cpf = d['contatoComplementarCpf'] as string | undefined;
    const tel = d['contatoComplementarTelefone'] as string | undefined;
    const email = d['contatoComplementarEmail'] as string | undefined;
    const trim = (s: string | undefined) => (s == null ? '' : String(s).trim());
    if (nome || cpf || tel || email) {
      const telRaw = (tel ?? '').replace(/\D/g, '');
      arr.push(this.criarGrupoContatoComplementar({
        nome: trim(nome),
        cpf: telRaw.length === 11 ? formatCpf(telRaw) : trim(cpf),
        telefone: telRaw.length >= 10 ? formatTelefone(telRaw) : trim(tel),
        email: trim(email)
      }));
    }
    const complementares = d['contatosComplementares'] as Array<{ nome?: string; cpf?: string; telefone?: string; email?: string }> | undefined;
    if (Array.isArray(complementares)) {
      complementares.slice(0, MAX_CONTATOS_COMPLEMENTARES).forEach((c) => {
        if (arr.length >= MAX_CONTATOS_COMPLEMENTARES) return;
        arr.push(this.criarGrupoContatoComplementar(c));
      });
    }
  }

  /**
   * Preenche latitude/longitude a partir do endereço quando o cadastro ainda não tem ponto.
   * Não substitui uma coordenada já informada no mapa ou no formulário.
   */
  private async preencherGeolocalizacaoPeloEndereco(): Promise<void> {
    if (this.coordenadaFormulario('latitude') != null && this.coordenadaFormulario('longitude') != null) {
      return;
    }
    const raw = this.form.getRawValue() as FormValue;
    const endereco = escolherEnderecoParaGeocode(raw.enderecos, this.loadedEnderecos);
    if (!endereco) return;
    try {
      const ponto = await firstValueFrom(this.enderecoGeo.buscar(endereco));
      if (!ponto) {
        this.toast.warning('Não foi possível obter a localização a partir do endereço.');
        return;
      }
      this.definirGeolocalizacao(ponto);
    } catch {
      this.toast.warning('Não foi possível obter a localização a partir do endereço.');
    }
  }

  coordenadaFormulario(campo: 'latitude' | 'longitude'): number | null {
    const bruto = this.form.get(campo)?.value;
    if (bruto == null || bruto === '') return null;
    const valor = Number(bruto);
    return Number.isFinite(valor) ? valor : null;
  }

  linkGeolocalizacao(): string | null {
    const latitude = this.coordenadaFormulario('latitude');
    const longitude = this.coordenadaFormulario('longitude');
    if (latitude == null || longitude == null || !coordenadaNoBrasil(latitude, longitude)) return null;
    return linkGoogleMaps(latitude, longitude);
  }

  definirGeolocalizacao(ponto: { latitude: number; longitude: number }): void {
    if (!coordenadaNoBrasil(ponto.latitude, ponto.longitude)) {
      this.toast.warning('A localização precisa estar no Brasil.');
      return;
    }
    this.form.patchValue({
      latitude: arredondarCoordenada(ponto.latitude),
      longitude: arredondarCoordenada(ponto.longitude)
    });
    this.cdr.markForCheck();
  }

  usarMinhaGeolocalizacao(): void {
    if (!navigator.geolocation) {
      this.toast.warning('Este navegador não informa a localização.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (posicao) => {
        this.definirGeolocalizacao({
          latitude: posicao.coords.latitude,
          longitude: posicao.coords.longitude
        });
      },
      () => this.toast.warning('Não foi possível obter a localização deste dispositivo.')
    );
  }

  async compartilharGeolocalizacao(): Promise<void> {
    const link = this.linkGeolocalizacao();
    if (!link) {
      this.toast.warning('Informe um ponto no Brasil para compartilhar.');
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      this.toast.success('Link da localização copiado.');
    } catch {
      this.toast.warning('Não foi possível copiar o link. Abra o endereço exibido abaixo.');
    }
  }

  /** Base64 sem prefixo data URL — ASP.NET desserializa em `byte[] Contrato`. */
  private lerContratoBase64(): Promise<string | null> {
    const file = this.contratoPdf;
    if (!file) return Promise.resolve(null);
    return file.arrayBuffer().then((buffer) => {
      const bytes = new Uint8Array(buffer);
      let binary = '';
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
      }
      return btoa(binary);
    });
  }

  onContratoPdfChange(event: Event): void {
    this.contratoPdfError = null;
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf') {
      this.contratoPdfError = 'Apenas arquivos PDF são aceitos.';
      input.value = '';
      return;
    }
    const maxMb = 10;
    if (file.size > maxMb * 1024 * 1024) {
      this.contratoPdfError = `O arquivo deve ter no máximo ${maxMb} MB.`;
      input.value = '';
      return;
    }
    this.contratoPdf = file;
  }

  removerContratoPdf(): void {
    this.contratoPdf = null;
    this.contratoPdfError = null;
  }

  get cnpjErrorMessage(): string | null {
    const errors = this.form.get('pessoa.cnpj')?.errors;
    if (!errors) return null;
    if (errors['required']) return 'CNPJ é obrigatório.';
    const doc = errors['documento'];
    return doc && typeof doc === 'object' && 'message' in doc ? String(doc.message) : null;
  }
}

function horaFormulario(valor: string | null | undefined): string {
  const match = String(valor ?? '').match(/^(\d{2}):(\d{2})/);
  return match ? `${match[1]}:${match[2]}` : '';
}
