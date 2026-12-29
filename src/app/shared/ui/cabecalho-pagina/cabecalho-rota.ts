import { Signal, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { filter, map, startWith } from 'rxjs/operators';

/** Cabeçalho da tela, declarado em `data.cabecalho` na rota filha de um layout. */
export interface CabecalhoRota {
  titulo: string;
  descricao: string;
  icone: string;
}

/**
 * Cabeçalho da rota aberta dentro do layout. Fica `null` quando a tela já traz o próprio título,
 * para não mostrar dois.
 */
export function injectCabecalhoRota(): Signal<CabecalhoRota | null> {
  const rota = inject(ActivatedRoute);
  const ler = (): CabecalhoRota | null => rota.snapshot.firstChild?.data['cabecalho'] ?? null;
  return toSignal(
    inject(Router).events.pipe(
      filter((e) => e instanceof NavigationEnd),
      startWith(null),
      map(ler)
    ),
    { initialValue: null }
  );
}
