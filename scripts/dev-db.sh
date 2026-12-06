#!/bin/sh
# Salinan database untuk pengembangan, supaya `make dev` / `make test` tidak pernah menyentuh data asli.
#
#   scripts/dev-db.sh create <db>   buat <db> (salinan data asli `catatanku`) + <db>_test (kosong)
#   scripts/dev-db.sh reset  <db>   hapus lalu buat ulang keduanya
#   scripts/dev-db.sh drop   <db>   hapus <db> dan <db>_test
#
# Nama <db> wajib diawali `catatanku_dev` — database asli tidak bisa disentuh lewat skrip ini.
set -eu

SRC_URL="postgres:///catatanku?host=/tmp"
HOST=/tmp

cmd=${1:-}
db=${2:-}
case "$db" in
  catatanku_dev|catatanku_dev_*) ;;
  *) echo "nama database harus diawali catatanku_dev (dapat: '$db')" >&2; exit 2 ;;
esac

exists() { psql -h "$HOST" -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '$1'" | grep -q 1; }

drop() {
  for d in "$db" "${db}_test"; do
    if exists "$d"; then dropdb -h "$HOST" --force "$d"; echo "dihapus: $d"; fi
  done
}

create() {
  if exists "$db"; then
    echo "sudah ada: $db (pakai 'reset' untuk menyalin ulang)"
  else
    createdb -h "$HOST" "$db"
    # pg_dump hanya membaca database asli; isinya dipulihkan ke salinan.
    pg_dump --no-owner --no-acl "$SRC_URL" | psql -q -h "$HOST" -d "$db" -v ON_ERROR_STOP=1 >/dev/null
    echo "dibuat: $db (salinan catatanku)"
  fi
  if exists "${db}_test"; then
    echo "sudah ada: ${db}_test"
  else
    createdb -h "$HOST" "${db}_test"
    echo "dibuat: ${db}_test (kosong, untuk make test)"
  fi
}

case "$cmd" in
  create) create ;;
  reset) drop; create ;;
  drop) drop ;;
  *) sed -n '2,8p' "$0" >&2; exit 2 ;;
esac
