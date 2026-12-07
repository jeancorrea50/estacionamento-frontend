import { computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import type { ApexTheme } from 'ng-apexcharts';
import { ThemeService } from '../../../../../core/services/theme.service';

/** Cores fixas das séries das abas de Banco de Dados (iguais nos temas claro e escuro). */
export const BD_CORES = {
  dados: '#3b82f6',
  log: '#a855f7',
  livre: '#94a3b8',
  ok: '#22c55e',
  atencao: '#f59e0b',
  critico: '#ef4444',
  info: '#06b6d4',
} as const;

export function corNivel(nivel: 'ok' | 'atencao' | 'critico'): string {
  return BD_CORES[nivel];
}

/**
 * Tema dos gráficos ApexCharts acompanhando o ThemeService (mesmo critério da tela de custos).
 * Chamar no contexto de injeção (campo de componente).
 */
export function criarTemaGraficos() {
  const themeService = inject(ThemeService);
  const config = toSignal(themeService.theme$, { initialValue: themeService.getCurrentTheme() });

  const escuro = computed(() => {
    const mode = config().mode;
    if (mode === 'dark') return true;
    if (mode === 'light') return false;
    return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  return {
    escuro,
    eixo: computed(() => (escuro() ? '#8ea0b8' : '#4870a0')),
    grade: computed(() => (escuro() ? 'rgba(148, 163, 184, 0.22)' : 'rgba(72, 112, 160, 0.22)')),
    tema: computed<ApexTheme>(() => ({ mode: escuro() ? 'dark' : 'light' })),
    tooltip: computed<'dark' | 'light'>(() => (escuro() ? 'dark' : 'light')),
  };
}
