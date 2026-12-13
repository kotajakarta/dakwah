#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

MODE="local"
FRONTEND_PORT="${FRONTEND_PORT:-5173}"
BACKEND_PORT="${BACKEND_PORT:-}"

usage() {
  cat <<'EOF'
Penggunaan: ./dev.sh [opsi]

Opsi:
  (tanpa opsi)       Jalankan lokal saja (127.0.0.1)
  -t, --tailscale    Expose backend & frontend agar bisa diakses via IP/MagicDNS Tailscale
  -s, --tailscale-serve
                     Jalankan lokal + aktifkan HTTPS lewat `tailscale serve` (proxy /api lewat Vite)
  -h, --help         Tampilkan bantuan ini

Variabel lingkungan opsional:
  FRONTEND_PORT      Port Vite (default: 5173)
  BACKEND_PORT       Port NestJS (default: PORT dari .env atau 3001)
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    -t|--tailscale|tailscale)
      MODE="tailscale"
      shift
      ;;
    -s|--tailscale-serve|tailscale-serve)
      MODE="tailscale-serve"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Opsi tidak dikenal: $1" >&2
      usage
      exit 1
      ;;
  esac
done

# Muat PORT dari root .env jika ada (tanpa mencetak rahasia)
if [[ -f "$ROOT_DIR/.env" && -z "$BACKEND_PORT" ]]; then
  ENV_PORT="$(grep -E '^PORT=' "$ROOT_DIR/.env" | tail -n 1 | cut -d'=' -f2- | tr -d '[:space:]"'"'" || true)"
  if [[ -n "$ENV_PORT" ]]; then
    BACKEND_PORT="$ENV_PORT"
  fi
fi
BACKEND_PORT="${BACKEND_PORT:-3001}"

# Pastikan dependensi monorepo sudah terpasang
if [[ ! -d "$ROOT_DIR/node_modules" && ! -d "$ROOT_DIR/backend/node_modules" ]]; then
  echo "[dev.sh] Dependensi belum terpasang. Menjalankan npm install..."
  npm install
fi

detect_tailscale_ip() {
  if ! command -v tailscale >/dev/null 2>&1; then
    echo "[dev.sh] Error: perintah 'tailscale' tidak ditemukan. Pastikan Tailscale sudah terpasang." >&2
    exit 1
  fi
  local ip
  ip="$(tailscale ip -4 2>/dev/null | head -n 1 | tr -d '[:space:]' || true)"
  if [[ -z "$ip" ]]; then
    echo "[dev.sh] Error: Tailscale tidak aktif atau belum terhubung (tailscale ip -4 kosong)." >&2
    exit 1
  fi
  echo "$ip"
}

detect_tailscale_dns() {
  if ! command -v tailscale >/dev/null 2>&1; then
    return 0
  fi
  if command -v node >/dev/null 2>&1; then
    tailscale status --json 2>/dev/null | node -e '
      let data = "";
      process.stdin.on("data", c => data += c);
      process.stdin.on("end", () => {
        try {
          const j = JSON.parse(data);
          const dns = (j?.Self?.DNSName || "").replace(/\.$/, "");
          if (dns) process.stdout.write(dns);
        } catch {}
      });
    ' 2>/dev/null || true
  fi
}

BACKEND_HOST="127.0.0.1"
VITE_HOST="127.0.0.1"
CORS_ORIGINS="http://localhost:${FRONTEND_PORT},http://127.0.0.1:${FRONTEND_PORT}"
API_BASE_URL="http://127.0.0.1:${BACKEND_PORT}/api"
TS_IP=""
TS_DNS=""
SERVE_STARTED=0

if [[ "$MODE" == "tailscale" ]]; then
  TS_IP="$(detect_tailscale_ip)"
  TS_DNS="$(detect_tailscale_dns)"
  BACKEND_HOST="0.0.0.0"
  VITE_HOST="0.0.0.0"
  CORS_ORIGINS="${CORS_ORIGINS},http://${TS_IP}:${FRONTEND_PORT}"
  if [[ -n "$TS_DNS" ]]; then
    CORS_ORIGINS="${CORS_ORIGINS},http://${TS_DNS}:${FRONTEND_PORT},https://${TS_DNS}"
  fi
  API_BASE_URL="http://${TS_IP}:${BACKEND_PORT}/api"
elif [[ "$MODE" == "tailscale-serve" ]]; then
  TS_IP="$(detect_tailscale_ip)"
  TS_DNS="$(detect_tailscale_dns)"
  BACKEND_HOST="127.0.0.1"
  VITE_HOST="127.0.0.1"
  API_BASE_URL="/api"
  if [[ -n "$TS_DNS" ]]; then
    CORS_ORIGINS="${CORS_ORIGINS},https://${TS_DNS},http://${TS_DNS}"
  fi
fi

BACKEND_PID=""
FRONTEND_PID=""

kill_port() {
  local port="$1"
  local pids=""
  if command -v lsof >/dev/null 2>&1; then
    pids="$(lsof -ti "tcp:${port}" -sTCP:LISTEN 2>/dev/null || true)"
  elif command -v fuser >/dev/null 2>&1; then
    pids="$(fuser "${port}/tcp" 2>/dev/null || true)"
  fi

  if [[ -n "$pids" ]]; then
    echo "[dev.sh] Menghentikan proses pada port ${port} (PID: ${pids//$'\n'/ })..."
    # shellcheck disable=SC2086
    kill -9 $pids 2>/dev/null || true
    sleep 0.5
  fi
}

cleanup() {
  local exit_code=$?
  echo ""
  echo "[dev.sh] Menghentikan server development..."
  if [[ -n "$FRONTEND_PID" ]] && kill -0 "$FRONTEND_PID" 2>/dev/null; then
    kill "$FRONTEND_PID" 2>/dev/null || true
  fi
  if [[ -n "$BACKEND_PID" ]] && kill -0 "$BACKEND_PID" 2>/dev/null; then
    kill "$BACKEND_PID" 2>/dev/null || true
  fi
  kill_port 3034
  if [[ "$SERVE_STARTED" -eq 1 ]]; then
    tailscale serve --https=443 off >/dev/null 2>&1 || true
  fi
  wait 2>/dev/null || true
  exit "$exit_code"
}

trap cleanup INT TERM EXIT

kill_port 3034

echo "============================================================"
echo " Divisi Dakwah Monorepo — Mode: ${MODE}"
echo "------------------------------------------------------------"
echo " Backend  (Lokal)     : http://127.0.0.1:${BACKEND_PORT}/api"
echo " Frontend (Lokal)     : http://localhost:${FRONTEND_PORT}"
if [[ "$MODE" == "tailscale" ]]; then
  echo " Backend  (Tailscale) : http://${TS_IP}:${BACKEND_PORT}/api"
  echo " Frontend (Tailscale) : http://${TS_IP}:${FRONTEND_PORT}"
  if [[ -n "$TS_DNS" ]]; then
    echo " Frontend (MagicDNS)  : http://${TS_DNS}:${FRONTEND_PORT}"
  fi
elif [[ "$MODE" == "tailscale-serve" ]]; then
  if [[ -n "$TS_DNS" ]]; then
    echo " Tailscale HTTPS      : https://${TS_DNS}"
  else
    echo " Tailscale IP         : ${TS_IP} (via tailscale serve)"
  fi
fi
echo "============================================================"

HOST="$BACKEND_HOST" \
PORT="$BACKEND_PORT" \
CORS_ORIGIN="$CORS_ORIGINS" \
  npm --workspace=backend run start:dev &
BACKEND_PID=$!

FRONTEND_PORT="$FRONTEND_PORT" \
BACKEND_PORT="$BACKEND_PORT" \
VITE_API_BASE_URL="$API_BASE_URL" \
  npm --workspace=frontend run dev -- --host "$VITE_HOST" --port "$FRONTEND_PORT" &
FRONTEND_PID=$!

if [[ "$MODE" == "tailscale-serve" ]]; then
  sleep 2
  if tailscale serve --bg "http://127.0.0.1:${FRONTEND_PORT}"; then
    SERVE_STARTED=1
  else
    echo "[dev.sh] Peringatan: gagal menjalankan 'tailscale serve'. Anda dapat mencoba mode './dev.sh --tailscale'." >&2
  fi
fi

wait "$BACKEND_PID" "$FRONTEND_PID"
