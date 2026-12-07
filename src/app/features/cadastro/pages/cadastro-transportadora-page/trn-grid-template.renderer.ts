import { ChangeDetectionStrategy, ChangeDetectorRef, Component, inject, type TemplateRef } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import type { ICellRendererAngularComp } from 'ag-grid-angular';
import type { ICellRendererParams } from 'ag-grid-community';

export interface TrnGridTemplateContext<T> {
  $implicit: T;
}

export interface TrnGridTemplateParams<T> {
  /** `ng-template` declarado no HTML da página (herda os estilos encapsulados dela). */
  template: () => TemplateRef<TrnGridTemplateContext<T>> | undefined;
}

/**
 * Renderer de célula / linha de largura total que desenha um `ng-template` da própria página.
 * Usado na tela de transportadora para o expansor da frota (linha de detalhe) e células com markup próprio.
 */
@Component({
  selector: 'app-trn-grid-template',
  standalone: true,
  imports: [NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (tpl && ctx) {
      <ng-container *ngTemplateOutlet="tpl; context: ctx" />
    }
  `,
  styles: [
    `
      :host {
        display: flex;
        align-items: center;
        width: 100%;
        height: 100%;
        min-width: 0;
      }
    `,
  ],
})
export class TrnGridTemplateRenderer<T = unknown> implements ICellRendererAngularComp {
  private readonly cdr = inject(ChangeDetectorRef);
  tpl: TemplateRef<TrnGridTemplateContext<T>> | null = null;
  ctx: TrnGridTemplateContext<T> | null = null;

  agInit(params: ICellRendererParams<T> & TrnGridTemplateParams<T>): void {
    this.refresh(params);
  }

  refresh(params: ICellRendererParams<T> & TrnGridTemplateParams<T>): boolean {
    this.tpl = params.template() ?? null;
    this.ctx = params.data != null ? { $implicit: params.data } : null;
    this.cdr.markForCheck();
    return true;
  }
}
