#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

IMAGE_NAME="localhost/dakwah:latest"
MIGRATOR_IMAGE="localhost/dakwah:migrator"
SERVICE_NAME="dakwah.service"
CONTAINER_UNIT_SRC="$ROOT_DIR/dakwah.container"
QUADLET_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/containers/systemd"
QUADLET_DEST="$QUADLET_DIR/dakwah.container"
NETWORK_NAME="global_net"
ENV_FILE="$ROOT_DIR/.env"

NO_CACHE=0
RUN_MIGRATE=0
FOLLOW_LOGS=0

usage() {
  cat <<'EOF'
Penggunaan: ./dep.sh [opsi]

Deploy aplikasi Divisi Dakwah ke Podman Quadlet (rootless) pada network global_net.

Opsi:
  --no-cache          Build image tanpa cache Podman
  --migrate           Jalankan `prisma migrate deploy` di network global_net sebelum restart
  --env-file <path>   Path file .env runtime (default: ./.env)
  --logs              Ikuti log container setelah deploy selesai
  -h, --help          Tampilkan bantuan ini
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --no-cache)
      NO_CACHE=1
      shift
      ;;
    --migrate)
      RUN_MIGRATE=1
      shift
      ;;
    --env-file)
      if [[ $# -lt 2 ]]; then
        echo "[dep.sh] Error: --env-file membutuhkan path file." >&2
        exit 1
      fi
      ENV_FILE="$2"
      shift 2
      ;;
    --logs)
      FOLLOW_LOGS=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "[dep.sh] Opsi tidak dikenal: $1" >&2
      usage
      exit 1
      ;;
  esac
done

if [[ "${EUID}" -eq 0 ]]; then
  echo "[dep.sh] Error: jalankan script ini sebagai user biasa (Podman rootless), bukan root." >&2
  exit 1
fi

for cmd in podman systemctl; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "[dep.sh] Error: perintah '$cmd' tidak ditemukan." >&2
    exit 1
  fi
done

if [[ ! -f "$CONTAINER_UNIT_SRC" ]]; then
  echo "[dep.sh] Error: file '$CONTAINER_UNIT_SRC' tidak ditemukan." >&2
  exit 1
fi

if [[ ! -f "$ENV_FILE" ]]; then
  echo "[dep.sh] Error: file environment '$ENV_FILE' tidak ditemukan." >&2
  echo "[dep.sh] Siapkan .env terlebih dahulu (lihat backend/.env.example)." >&2
  exit 1
fi

ENV_FILE="$(readlink -f "$ENV_FILE")"

# Fungsi pembaca nilai env aman (tanpa mengeksekusi isi .env dan tanpa mencetak nilai rahasia)
read_env_value() {
  local key="$1"
  local file="$2"
  local line
  line="$(grep -E "^${key}=" "$file" | tail -n 1 || true)"
  if [[ -z "$line" ]]; then
    return 0
  fi
  local val="${line#*=}"
  val="${val%$'\r'}"
  val="${val#\"}"
  val="${val%\"}"
  val="${val#\'}"
  val="${val%\'}"
  printf '%s' "$val"
}

echo "[dep.sh] Memeriksa network Podman '${NETWORK_NAME}'..."
if ! podman network exists "$NETWORK_NAME"; then
  echo "[dep.sh] Network '${NETWORK_NAME}' belum ada. Membuat network baru..."
  podman network create "$NETWORK_NAME" >/dev/null
fi

VITE_API_BASE_URL="$(read_env_value "VITE_API_BASE_URL" "$ENV_FILE")"
VITE_API_BASE_URL="${VITE_API_BASE_URL:-/api}"
VITE_SSO_ISSUER="$(read_env_value "VITE_SSO_ISSUER" "$ENV_FILE")"
if [[ -z "$VITE_SSO_ISSUER" ]]; then
  VITE_SSO_ISSUER="$(read_env_value "SSO_ISSUER" "$ENV_FILE")"
fi
VITE_SSO_ISSUER="${VITE_SSO_ISSUER:-https://sso.yts.sch.id}"
VITE_SSO_CLIENT_ID="$(read_env_value "VITE_SSO_CLIENT_ID" "$ENV_FILE")"
if [[ -z "$VITE_SSO_CLIENT_ID" ]]; then
  VITE_SSO_CLIENT_ID="$(read_env_value "SSO_CLIENT_ID" "$ENV_FILE")"
fi
VITE_SSO_CLIENT_ID="${VITE_SSO_CLIENT_ID:-pusdatin-spa}"

BUILD_ARGS=(
  -f "$ROOT_DIR/Containerfile"
  -t "$IMAGE_NAME"
  --build-arg "VITE_API_BASE_URL=${VITE_API_BASE_URL}"
  --build-arg "VITE_SSO_ISSUER=${VITE_SSO_ISSUER}"
  --build-arg "VITE_SSO_CLIENT_ID=${VITE_SSO_CLIENT_ID}"
)

if [[ "$NO_CACHE" -eq 1 ]]; then
  BUILD_ARGS+=(--no-cache)
fi

echo "[dep.sh] Membangun image '${IMAGE_NAME}'..."
podman build "${BUILD_ARGS[@]}" "$ROOT_DIR"

if [[ "$RUN_MIGRATE" -eq 1 ]]; then
  echo "[dep.sh] Menjalankan Prisma migrate deploy di network '${NETWORK_NAME}'..."
  podman build -f "$ROOT_DIR/Containerfile" --target builder -t "$MIGRATOR_IMAGE" "$ROOT_DIR" >/dev/null
  podman run --rm \
    --network "$NETWORK_NAME" \
    --env-file "$ENV_FILE" \
    "$MIGRATOR_IMAGE" \
    npm --workspace=backend run prisma:deploy
  podman rmi -f "$MIGRATOR_IMAGE" >/dev/null 2>&1 || true
fi

echo "[dep.sh] Memasang unit Quadlet ke '${QUADLET_DEST}'..."
mkdir -p "$QUADLET_DIR"
awk -v env_path="$ENV_FILE" '
  /^EnvironmentFile=/ { print "EnvironmentFile=" env_path; next }
  { print }
' "$CONTAINER_UNIT_SRC" > "$QUADLET_DEST"

echo "[dep.sh] Memuat ulang systemd user daemon dan menjalankan '${SERVICE_NAME}'..."
systemctl --user daemon-reload
systemctl --user restart "$SERVICE_NAME"

echo ""
echo "[dep.sh] Status service:"
systemctl --user status "$SERVICE_NAME" --no-pager -l || true

if command -v loginctl >/dev/null 2>&1; then
  LINGER_STATE="$(loginctl show-user "$USER" -p Linger --value 2>/dev/null || true)"
  if [[ "$LINGER_STATE" != "yes" ]]; then
    echo ""
    echo "[dep.sh] Catatan: linger belum aktif untuk user '${USER}'."
    echo "         Agar container tetap berjalan setelah logout SSH, jalankan:"
    echo "         loginctl enable-linger ${USER}"
  fi
fi

echo ""
echo "[dep.sh] Deploy selesai. Container 'dakwah' aktif di network '${NETWORK_NAME}'."
echo "         Lihat log: journalctl --user -u ${SERVICE_NAME} -f"

if [[ "$FOLLOW_LOGS" -eq 1 ]]; then
  exec journalctl --user -u "$SERVICE_NAME" -f
fi
