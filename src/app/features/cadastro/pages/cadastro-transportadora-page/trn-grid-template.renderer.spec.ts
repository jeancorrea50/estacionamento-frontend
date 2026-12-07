import { Component, TemplateRef, ViewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ICellRendererParams } from 'ag-grid-community';
import {
  TrnGridTemplateRenderer,
  type TrnGridTemplateContext,
  type TrnGridTemplateParams,
} from './trn-grid-template.renderer';

interface Row {
  id: number;
  nome: string;
}

@Component({
  standalone: true,
  template: `<ng-template #tpl let-row><span class="nome">{{ row.id }} - {{ row.nome }}</span></ng-template>`,
})
class HostComponent {
  @ViewChild('tpl', { static: true }) tpl!: TemplateRef<TrnGridTemplateContext<Row>>;
}

function params(data: Row | undefined, tpl: TemplateRef<TrnGridTemplateContext<Row>> | undefined) {
  return { data, template: () => tpl } as unknown as ICellRendererParams<Row> & TrnGridTemplateParams<Row>;
}

describe('TrnGridTemplateRenderer', () => {
  it('desenha o ng-template da página com a linha como contexto e atualiza no refresh', async () => {
    const host = TestBed.createComponent(HostComponent);
    host.detectChanges();
    const fixture = TestBed.createComponent(TrnGridTemplateRenderer<Row>);

    fixture.componentInstance.agInit(params({ id: 1, nome: 'Ana' }, host.componentInstance.tpl));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.nome')?.textContent).toBe('1 - Ana');

    expect(fixture.componentInstance.refresh(params({ id: 2, nome: 'Bia' }, host.componentInstance.tpl))).toBe(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.nome')?.textContent).toBe('2 - Bia');
  });

  it('não desenha nada sem template ou sem dados', () => {
    const host = TestBed.createComponent(HostComponent);
    host.detectChanges();
    const fixture = TestBed.createComponent(TrnGridTemplateRenderer<Row>);

    fixture.componentInstance.agInit(params(undefined, host.componentInstance.tpl));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.nome')).toBeNull();

    fixture.componentInstance.refresh(params({ id: 1, nome: 'Ana' }, undefined));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.nome')).toBeNull();
  });
});
