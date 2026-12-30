import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { vi } from 'vitest';
import { ConexaoService, type EstadoConexao } from '../../../leitura-placas/conexao.service';
import { FilaLeituras, type EspacoAparelho, type RegistroAparelho } from '../../../leitura-placas/fila-leituras';
import { FaixaConexaoComponent } from './faixa-conexao.component';
import { RegistrosAparelhoDialogComponent } from './registros-aparelho-dialog.component';

describe('Faixa de conexão', () => {
  const registro = (placa: string, etapa: RegistroAparelho['etapa'], motivo?: string): RegistroAparelho => ({
    eventoId: placa, patio: 'p', cameraId: 1, camera: 'portao_1', placa, confianca: 1, instante: 0, etapa, motivo,
  });
  const estado = signal<EstadoConexao>('ok');
  const fila = {
    pendentes: signal(0), recusados: signal(0), espaco: signal<EspacoAparelho>('ok'),
    registros: signal<RegistroAparelho[]>([]), recebidos: signal<RegistroAparelho[]>([]),
    descartar: vi.fn(), tentarAgora: vi.fn(),
  };
  const open = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    estado.set('ok');
    fila.pendentes.set(0);
    fila.recusados.set(0);
    fila.espaco.set('ok');
    TestBed.configureTestingModule({
      providers: [
        { provide: ConexaoService, useValue: { estado } },
        { provide: FilaLeituras, useValue: fila },
        { provide: MatDialog, useValue: { open } },
        { provide: MatDialogRef, useValue: { close: vi.fn() } },
        { provide: MAT_DIALOG_DATA, useValue: { timeZoneId: null } },
      ],
    });
  });

  it('some quando está tudo certo e muda com a conexão', () => {
    const f = TestBed.createComponent(FaixaConexaoComponent);
    const texto = () => {
      f.detectChanges();
      return (f.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ').trim();
    };
    expect(texto()).toBe('');
    estado.set('sem');
    fila.pendentes.set(3);
    expect(texto()).toContain('Sem conexão 3 registros guardados neste aparelho. O envio é automático');
    expect(texto()).toContain('Ver pendentes (3)');
    (f.nativeElement as HTMLElement).querySelector('button')!.click();
    expect(open).toHaveBeenCalledTimes(1);
    estado.set('lenta');
    fila.pendentes.set(1);
    expect(texto()).toContain('Internet lenta 1 registro guardado neste aparelho, enviando');
    estado.set('voltou');
    expect(texto()).toContain('Conexão restabelecida Enviando os registros guardados: falta 1.');
    fila.pendentes.set(0);
    expect(texto()).toContain('Todos os registros foram enviados.');
    fila.recusados.set(1);
    expect(texto()).toContain('não aceitou 1 registro');
  });

  it('sem espaço avisa mesmo com internet, e o que não foi aceito continua à vista', () => {
    const f = TestBed.createComponent(FaixaConexaoComponent);
    fila.espaco.set('cheio');
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain('Libere espaço');
    fila.espaco.set('ok');
    fila.recusados.set(1);
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain('O servidor não aceitou 1 registro deste aparelho.');
  });

  it('a janela separa o que falta conferir, enviar e o que já chegou', () => {
    fila.registros.set([registro('ABC1D23', 'enviar'), registro('XYZ9999', 'recusada', 'Placa inválida.')]);
    fila.recebidos.set([registro('QWE1A11', 'enviar')]);
    const f = TestBed.createComponent(RegistrosAparelhoDialogComponent);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect([...el.querySelectorAll('h3')].map((h) => h.textContent)).toEqual([
      'Precisa conferir (1)', 'Aguardando envio (1)', 'Recebidos pelo servidor (1)',
    ]);
    expect(el.textContent).toContain('Placa inválida.');
    el.querySelector<HTMLButtonElement>('[aria-label="Descartar a placa XYZ9999"]')!.click();
    expect(fila.descartar).toHaveBeenCalledWith('XYZ9999');
  });
});
