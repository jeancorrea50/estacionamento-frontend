#!/usr/bin/env bash
# Roda na VPS, chamado pelo deploy: recebe a imagem pronta pela entrada padrão (docker save | gzip) e a põe no ar.
# Se a versão nova não abrir, volta para a que estava rodando e termina com erro.
set -euo pipefail

NOME=estacionamento-frontend
GATEWAY=estacionamento-gateway
TRAVA=/tmp/gts-deploy-vps.lock

# Um deploy por vez entre TODOS os repositórios (o concurrency do GitHub é só por repo).
if command -v flock >/dev/null 2>&1; then
  [ -e "$TRAVA" ] || { touch "$TRAVA" && chmod 666 "$TRAVA"; } 2>/dev/null || true
  exec 9<"$TRAVA"
  echo "==> Aguardando trava de deploy da VPS"
  flock -w 600 9 || { echo "==> ERRO: outro deploy ocupa a VPS há mais de 10 min."; exit 1; }
else
  echo "==> AVISO: flock indisponível na VPS; deploy segue sem trava"
fi

subir() {
  docker compose up -d --no-build --remove-orphans || return 1
  # O gateway guarda o IP do container antigo.
  if docker ps -a --format '{{.Names}}' | grep -qx "$GATEWAY"; then docker restart "$GATEWAY"; fi
}

abriu() {
  for _ in $(seq 15); do
    if docker exec "$NOME" wget -q -O /dev/null http://127.0.0.1/ 2>/dev/null; then return 0; fi
    sleep 2
  done
  return 1
}

# Marca a imagem em uso antes de carregar a nova, que toma o nome dela: é para ela que o deploy volta.
ATUAL=$(docker inspect -f '{{.Image}}' "$NOME" 2>/dev/null || true)
if [ -n "$ATUAL" ]; then docker tag "$ATUAL" "$NOME:anterior"; fi
docker load

if subir && abriu; then
  docker image prune -f >/dev/null || true
  docker ps --filter "name=$NOME" --format 'table {{.Names}}\t{{.Status}}'
  echo "==> Deploy OK"
  exit 0
fi

echo "==> ERRO: a versão nova não abriu."
docker logs --tail 40 "$NOME" 2>&1 || true
if [ -n "$ATUAL" ]; then
  echo "==> Voltando para a versão anterior"
  docker tag "$NOME:anterior" "$NOME:latest"
  subir
  if abriu; then echo "==> Versão anterior no ar"; else echo "==> ERRO: a versão anterior também não abriu"; fi
fi
exit 1
