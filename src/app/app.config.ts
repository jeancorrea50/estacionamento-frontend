import { registerLocaleData } from '@angular/common';
import localePt from '@angular/common/locales/pt';
import {
  ApplicationConfig,
  DEFAULT_CURRENCY_CODE,
  LOCALE_ID,
  provideBrowserGlobalErrorListeners,
  provideZonelessChangeDetection
} from '@angular/core';
import {
  NavigationError,
  TitleStrategy,
  provideRouter,
  withNavigationErrorHandler,
} from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { MAT_DIALOG_DEFAULT_OPTIONS } from '@angular/material/dialog';
import { providePrimeNG } from 'primeng/config';
import Aura from '@primeuix/themes/aura';
import { provideCharts, withDefaultRegisterables } from 'ng2-charts';

import { routes } from './app.routes';
import { authInterceptor } from './core/api/interceptors/auth.interceptor';
import { apiRegistroInterceptor } from './core/api/interceptors/api-registro.interceptor';
import { errorInterceptor } from './core/api/interceptors/error.interceptor';
import { mutationThrottleInterceptor } from './core/api/interceptors/mutation-throttle.interceptor';
import { recoverFromChunkLoadFailure } from './core/utils/chunk-load-recovery';
import { AppTitleStrategy } from './core/routing/app-title.strategy';
import { provideDatasBr } from './shared/ui/campo-data/data-iso.adapter';

registerLocaleData(localePt);

export const appConfig: ApplicationConfig = {
  providers: [
    provideZonelessChangeDetection(),
    provideBrowserGlobalErrorListeners(),
    /** Pipes de moeda, número e data no padrão brasileiro (R$ 1.234,56). */
    { provide: LOCALE_ID, useValue: 'pt-BR' },
    { provide: DEFAULT_CURRENCY_CODE, useValue: 'BRL' },
    provideDatasBr(),
    provideRouter(
      routes,
      withNavigationErrorHandler((error: NavigationError) => {
        recoverFromChunkLoadFailure(error.error ?? error);
      })
    ),
    /** Título da aba: title da rota → rótulo do menu → "GTSistemas" (não fica preso entre telas). */
    { provide: TitleStrategy, useClass: AppTitleStrategy },
    provideHttpClient(
      withInterceptors([authInterceptor, mutationThrottleInterceptor, errorInterceptor, apiRegistroInterceptor])
    ),
    /** Angular Material + PrimeNG (ripple, overlays, etc.) */
    provideAnimationsAsync(),
    /** Modais: fecham só por X / Cancelar / Voltar — não por clique no backdrop nem Esc. */
    {
      provide: MAT_DIALOG_DEFAULT_OPTIONS,
      useValue: { disableClose: true },
    },
    providePrimeNG({
      theme: {
        preset: Aura,
        options: {
          darkModeSelector: 'html.theme-dark, .theme-dark'
        }
      }
    }),
    /** ng2-charts (Chart.js): registra controllers/elements padrão uma vez na aplicação */
    provideCharts(withDefaultRegisterables())
  ]
};
