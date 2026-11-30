#!/usr/bin/env bash
# Progress counters for the data and API layers migration (docs/specs/data-api-layers-milestones.md, section 3).
# Paste the output in every PR description (before and after). The patterns are approximate; the M2 enforcement
# tests are the exact version.
set -u
cd "$(dirname "$0")/.."

NON_TEST='\.test\.|/test/'
METHODS='readJSON|writeJSON|readCSV|writeCSV|readBinary|writeBinary|exists|listFiles|delete|subscribe'
EVENTS='data-changed|budget-changed|tax-store-changed|allocation-changed|tools-changed|growth-settings-changed|labs-changed'

src() { grep -rE "$@" src --include=*.ts --include=*.tsx 2>/dev/null | grep -vE "$NON_TEST"; }
src_files() { grep -rEl "$@" src --include=*.ts --include=*.tsx 2>/dev/null | grep -vE "$NON_TEST"; }
# Layer 1 is allowed to touch files; count only code outside src/data once it exists.
outside_data() { grep -v '^src/data/'; }
# The one e2e-only listener (see src/enforcement/events.test.ts) lives here; it is reported on its own line.
E2E_LISTENER='src/app/e2eVault.ts'
# Counts event listeners, dispatches and constructors that name a data event, across line breaks.
event_sites() {
  find src \( -name '*.ts' -o -name '*.tsx' \) -print | grep -vE "$NON_TEST" | grep -vFx "${1:-}" |
    xargs perl -0777 -ne '
      my $n = 0;
      $n++ while /(?:addEventListener|removeEventListener)\(\s*[\x27"`](?:'"$EVENTS"')[\x27"`]|new\s+(?:Custom)?Event\(\s*[\x27"`](?:'"$EVENTS"')[\x27"`]/g;
      print "$n\n" if $n;' |
    awk '{ total += $1 } END { print total + 0 }'
}

printf '%-62s %s\n' "Files that call useFileStore() (goal 0)" "$(src_files 'useFileStore\(\)' | wc -l | tr -d ' ')"
printf '%-62s %s\n' "Files that call fileStore.<method> directly (goal 0)" "$(src_files "fileStore\.($METHODS)" | outside_data | wc -l | tr -d ' ')"
printf '%-62s %s\n' "Direct fileStore.<method> calls (goal 0)" "$(src -n "fileStore\.($METHODS)" | outside_data | wc -l | tr -d ' ')"
printf '%-62s %s\n' "Data-event listener or constructor sites (goal 0)" "$(event_sites "$E2E_LISTENER")"
printf '%-62s %s\n' "  e2e-only listener sites kept in app/e2eVault.ts (allowed)" "$(
  perl -0777 -ne '$n++ while /addEventListener\(\s*[\x27"`](?:'"$EVENTS"')/g; END { print $n + 0 }' "$E2E_LISTENER"
)"
printf '%-62s %s\n' "Data path literal lines outside layer 1 (goal 0)" "$(src -n "'(profile|accounts|goals|allocation|leverage|fi-simulations|savings-tracker-overrides|paydown-loans)\.json'|['\`\"](balances|transactions|budget|taxes)/" | outside_data | grep -v '^src/data/format/paths.ts' | wc -l | tr -d ' ')"
printf '%-62s %s\n' "src/data/legacy/ files, bridges (goal 0)" "$(ls src/data/legacy 2>/dev/null | wc -l | tr -d ' ')"
