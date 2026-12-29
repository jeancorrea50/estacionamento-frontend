import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { describe, expect, it } from 'vitest';
import { CampoDataComponent, normalizarHora } from './campo-data.component';
import { DATAS_BR, dataBrParaIso } from './data-iso.adapter';

@Component({
  standalone: true,
  imports: [CampoDataComponent, FormsModule],
  template: `<app-campo-data
    [comHora]="comHora()"
    [obrigatorio]="obrigatorio()"
    [ngModel]="valor()"
    (ngModelChange)="valor.set($event)"
  />`,
})
class HostComponent {
  readonly valor = signal('2026-12-28');
  readonly comHora = signal(false);
  readonly obrigatorio = signal(false);
}

describe('CampoDataComponent', () => {
  async function criar(cfg: (h: HostComponent) => void = () => undefined) {
    TestBed.configureTestingModule({ imports: [HostComponent], providers: DATAS_BR });
    const f = TestBed.createComponent(HostComponent);
    cfg(f.componentInstance);
    const estabilizar = async () => {
      f.detectChanges();
      await f.whenStable();
      f.detectChanges();
    };
    await estabilizar();
    const campos = () => [...f.nativeElement.querySelectorAll('input')] as HTMLInputElement[];
    const digitar = async (i: number, texto: string, sair = true) => {
      campos()[i].value = texto;
      campos()[i].dispatchEvent(new Event('input'));
      if (sair) campos()[i].dispatchEvent(new Event('blur'));
      await estabilizar();
    };
    return { host: f.componentInstance, campos, digitar };
  }

  it('mostra dd/mm/aaaa e devolve ISO', async () => {
    const { host, campos, digitar } = await criar();
    expect(campos()[0].value).toBe('28/12/2026');
    await digitar(0, '05/01/2027');
    expect(host.valor()).toBe('2027-01-05');
    await digitar(0, '06012027');
    expect(host.valor()).toBe('2027-01-06');
    expect(campos()[0].value).toBe('06/01/2027');
  });

  it('não apaga o texto enquanto a data está incompleta; ao sair, o inválido some', async () => {
    const { host, campos, digitar } = await criar();
    await digitar(0, '28/12/202', false);
    expect(campos()[0].value).toBe('28/12/202');
    expect(host.valor()).toBe('');
    await digitar(0, '31/02/2026');
    expect(campos()[0].value).toBe('');
    expect(host.valor()).toBe('');
  });

  it('obrigatório mantém a última data válida', async () => {
    const { host, campos, digitar } = await criar((h) => h.obrigatorio.set(true));
    await digitar(0, '');
    expect(host.valor()).toBe('2026-12-28');
    expect(campos()[0].value).toBe('28/12/2026');
  });

  it('com hora usa o mesmo valor do datetime-local', async () => {
    const { host, campos, digitar } = await criar((h) => {
      h.comHora.set(true);
      h.valor.set('2026-12-28T15:45');
    });
    expect(campos().map((c) => c.value)).toEqual(['28/12/2026', '15:45']);
    await digitar(1, '930');
    expect(host.valor()).toBe('2026-12-28T09:30');
    expect(campos()[1].value).toBe('09:30');
  });

  it('recusa data e hora inexistentes', () => {
    expect(dataBrParaIso('31/02/2026')).toBeNull();
    expect(dataBrParaIso('12/28/2026')).toBeNull();
    expect(dataBrParaIso('8/1/2026')).toBe('2026-01-08');
    expect(normalizarHora('24:00')).toBeNull();
    expect(normalizarHora('12:60')).toBeNull();
  });
});
