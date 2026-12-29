export const RegraSemAgendamento = { PedirOperador: 1, LiberarAutomatico: 2 } as const;
export const DadosObrigatoriosEntrada = { CadastroCompleto: 1, SomentePlaca: 2 } as const;

/** Regras do pátio para a tela Entrada e saída. */
export interface ParametrosEntradaInput {
  liberacaoAutomaticaCamera: boolean;
  somenteAgendamento: boolean;
  regraSemAgendamento: number;
  dadosObrigatoriosEntrada: number;
}

export interface ParametrosEntrada extends ParametrosEntradaInput {
  /** Falso = pátio sem fuso horário: os parâmetros ainda não podem ser gravados. */
  configurado: boolean;
}
