/** Contrato de `GET|PUT /api/auth/Usuario/me` (MeuPerfilOutput / MeuPerfilInput do backend). */
export interface MeuPerfilEndereco {
  cep: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  estado: string | null;
}

export interface MeuPerfil {
  usuarioId: number;
  userName: string;
  email: string | null;
  emailConfirmado: boolean;
  perfil: string | null;
  nome: string | null;
  telefone: string | null;
  documento: string | null;
  /** Link temporário (5 min); null quando não há foto. */
  fotoUrl?: string | null;
  /** Nome e endereço só são editáveis quando a pessoa é física e exclusiva do usuário. */
  podeEditarDadosPessoais: boolean;
  motivoBloqueioDadosPessoais: string | null;
  endereco: MeuPerfilEndereco | null;
}

export interface MeuPerfilInput {
  nome: string | null;
  telefone: string | null;
  /** null mantém o endereço atual (obrigatório quando os dados pessoais estão bloqueados). */
  endereco: MeuPerfilEndereco | null;
}

/** Contrato de `POST /api/auth/Usuario/me/alterar-senha`. */
export interface AlterarMinhaSenhaInput {
  senhaAtual: string;
  novaSenha: string;
  confirmarNovaSenha: string;
}

/** Contrato de `POST /api/auth/Usuario/me/alterar-email` (o e-mail só muda após confirmar o link). */
export interface AlterarMeuEmailInput {
  novoEmail: string;
  senhaAtual: string;
}

export interface AlterarMeuEmailOutput {
  novoEmail: string;
  emailDeConfirmacaoEnviado: boolean;
}

/** Resultado de `POST /api/auth/Usuario/confirmar-troca-email` (rota pública, código `c` do link). */
export interface ConfirmarTrocaEmailOutput {
  emailAlterado: boolean;
  usuarioId: number;
  email: string;
}
