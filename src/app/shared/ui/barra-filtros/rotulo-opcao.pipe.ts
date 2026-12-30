import { Pipe, PipeTransform } from '@angular/core';

interface Opcao {
  value?: unknown;
  valor?: unknown;
  id?: unknown;
  rota?: unknown;
  label?: string | null;
  rotulo?: string | null;
  nome?: string | null;
  titulo?: string | null;
}

/** Texto da opção escolhida num select, para a etiqueta do filtro. Vazio quando nada foi escolhido. */
@Pipe({ name: 'rotuloOpcao', standalone: true })
export class RotuloOpcaoPipe implements PipeTransform {
  transform(valor: unknown, opcoes: readonly Opcao[] | null | undefined): string {
    if (valor === null || valor === undefined || valor === '') return '';
    const o = opcoes?.find((x) => (x.value ?? x.valor ?? x.id ?? x.rota) === valor);
    return o?.label ?? o?.rotulo ?? o?.nome ?? o?.titulo ?? String(valor);
  }
}
