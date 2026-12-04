#!/usr/bin/env bash
set -euo pipefail

out=$1
root=$(mktemp -d "$RUNNER_TEMP/survey-overlay.XXXXXXXX")
mkdir "$root/loans-base" "$root/east-base" "$root/donor" "$out"
[[ "$REQUEST" =~ ^[0-9a-f]{24}$ ]]
[[ "$GITHUB_SHA" =~ ^[0-9a-f]{40}$ ]]

fetch() {
  local tag=$1 name=$2 digest=$3 output=$4
  curl --fail --location --retry 2 --silent --show-error \
    "https://github.com/rwmqx7dwb5-arch/IntMap/releases/download/$tag/$name" --output "$output"
  printf '%s  %s\n' "$digest" "$output" | sha256sum --check
}

fetch data-border-detail-f94dc46d6dfd border-detail-f94dc46d6dfd.tar.gz \
  11a3aac564ef79b40343aba0a156e7aa77e5322526cf98a1ae101b4f9c5ba3af "$root/donor.tar.gz" &
donor_pid=$!
fetch data-border-detail-ec07e2d7e4e3 border-detail-ec07e2d7e4e3.tar.gz \
  c44af81dd7af808271bb6ea59d6c237a34ac2b8d91a75f6e0690ab280b0b75fe "$root/loans.tar.gz" &
loans_pid=$!
fetch data-border-detail-2d2f772daaa5 border-detail-2d2f772daaa5.tar.gz \
  797aa8c08a857b3dd865881a264878bc186684e70b3a6ffab8037db19d241d91 "$root/east.tar.gz" &
east_pid=$!
wait "$donor_pid"
wait "$loans_pid"
wait "$east_pid"

tar --extract --gzip --file "$root/donor.tar.gz" --directory "$root/donor"
tar --extract --gzip --file "$root/loans.tar.gz" --directory "$root/loans-base"
tar --extract --gzip --file "$root/east.tar.gz" --directory "$root/east-base"

node cloud-input/survey-detail-overlay.mjs "$PWD" "$root/donor" "$root/donor.tar.gz" \
  "$root/loans-base" cloud-input/loans-detail-pin.json ec07e2d7e4e3bae25b888a95671229267219e054390d62914edf862cff97eab9 "$root/loans" \
  "$root/east-base" cloud-input/east-detail-pin.json 2d2f772daaa529d27d2cbb39fbaf585a22317ed8b8c528e1d4fcd610513e8245 "$root/east"
node cloud-input/publish-survey-overlay.mjs "$root" "$out"
