import { Injectable, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { NAV, NavEntry, flattenNav } from '../layout/shell/nav.config';

export const APP_TITLE = 'GTSistemas';

/** Rótulo do item de menu mais específico que casa com a URL (mesma regra do NavService.ativo). */
export function rotuloDoMenuPorUrl(url: string, destinos: NavEntry[] = flattenNav(NAV)): string | null {
  const caminho = url.split(/[?#]/)[0];
  let melhor: NavEntry | null = null;
  let tam = -1;
  for (const d of destinos) {
    for (const r of [d.item.route, ...(d.item.match ?? [])]) {
      if (r && (caminho === r || caminho.startsWith(r + '/')) && r.length > tam) {
        melhor = d;
        tam = r.length;
      }
    }
  }
  return melhor?.item.label ?? null;
}

/**
 * Título da aba do navegador em toda navegação.
 *
 * O `DefaultTitleStrategy` do Angular só altera `document.title` quando a rota tem `title`;
 * como quase nenhuma rota define `title`, o título de uma tela que define
 * (ex.: "Convites de Transportadora") ficava preso nas telas seguintes.
 * Aqui: `title` da rota → rótulo do menu (nav.config) → "GTSistemas".
 */
@Injectable({ providedIn: 'root' })
export class AppTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const daRota = this.buildTitle(snapshot)?.trim();
    const nome = daRota || rotuloDoMenuPorUrl(snapshot.url);
    this.title.setTitle(nome ? `${nome} · ${APP_TITLE}` : APP_TITLE);
  }
}
