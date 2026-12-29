import { expect, test } from '@playwright/test';

/** Base64url sem `Buffer` (evita exigir @types/node no projeto Angular). */
function toBase64Url(value: Record<string, unknown>): string {
  const json = JSON.stringify(value);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function buildFakeJwt(): string {
  const now = Math.floor(Date.now() / 1000);
  const header = toBase64Url({ alg: 'HS256', typ: 'JWT' });
  const payload = toBase64Url({
    sub: 'e2e-user',
    unique_name: 'e2e.user@gts.local',
    perfil: 'Admin',
    Permission: ['*'],
    exp: now + 60 * 60,
  });
  return `${header}.${payload}.signature`;
}

test.beforeEach(async ({ page }) => {
  const token = buildFakeJwt();
  await page.addInitScript((jwt: string) => {
    localStorage.setItem('isLoggedIn', 'true');
    localStorage.setItem('authToken', jwt);
    localStorage.setItem(
      'loggedUser',
      JSON.stringify({
        username: 'e2e.user@gts.local',
        perfil: 'Admin',
        permissionKeys: ['*'],
      })
    );
    sessionStorage.setItem('gts_session_estacionamento', JSON.stringify({ id: 1, nome: 'Pátio E2E' }));
  }, token);
});

test('registra entrada pela placa e envia os dados do motorista', async ({ page }) => {
  // API simulada: placa e CPF sem cadastro (404) e listas vazias.
  await page.route(/\/estac\/(api|notification)\//, (route) => {
    const cadastroNovo = /buscar-por-placa|cpf|cnpj/i.test(route.request().url());
    return cadastroNovo
      ? route.fulfill({ status: 404, json: { success: false, notifications: ['Não encontrado.'] } })
      : route.fulfill({ json: { success: true, result: [] } });
  });

  await page.goto('/app/patio/entrada-saida');
  await page.getByRole('button', { name: /Registrar entrada de veículo/ }).click();

  const modal = page.getByRole('dialog', { name: 'Registrar Entrada' });
  const consultaPlaca = page.waitForRequest(/buscar-por-placa\/ABC-?1D23/i);
  await modal.getByLabel('Placa do veículo').fill('abc1d23');
  await consultaPlaca;

  await modal.getByLabel('CPF do motorista').fill('52998224725');
  await modal.getByLabel('Motorista *', { exact: true }).fill('Motorista E2E');

  const gravacao = page.waitForRequest((r) => r.method() === 'POST' && /EntradaSaida|Movimento/i.test(r.url()));
  await modal.getByRole('button', { name: 'Confirmar entrada' }).click();
  const enviado = JSON.stringify((await gravacao).postDataJSON());
  expect(enviado).toContain('ABC1D23');
  expect(enviado).toContain('52998224725');
});
