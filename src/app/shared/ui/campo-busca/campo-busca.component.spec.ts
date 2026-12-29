import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { CampoBuscaComponent } from './campo-busca.component';

@Component({
  standalone: true,
  imports: [CampoBuscaComponent, FormsModule],
  template: `
    <app-campo-busca (limpo)="limpos = limpos + 1">
      <input placeholder="Buscar" [ngModel]="texto()" (ngModelChange)="texto.set($event)" />
    </app-campo-busca>
  `,
})
class HostComponent {
  readonly texto = signal('ABC');
  limpos = 0;
}

describe('CampoBuscaComponent', () => {
  it('lupa vem antes do campo, "x" depois, e limpar esvazia pelo binding da tela', async () => {
    const f = TestBed.createComponent(HostComponent);
    f.detectChanges();
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    const ordem = [...el.querySelector('app-campo-busca')!.children].map((x) => x.tagName);
    expect(ordem).toEqual(['SPAN', 'INPUT', 'BUTTON']);

    el.querySelector<HTMLButtonElement>('.campo-busca__limpar')!.click();
    expect(f.componentInstance.texto()).toBe('');
    expect(el.querySelector('input')!.value).toBe('');
    expect(f.componentInstance.limpos).toBe(1);
  });
});
