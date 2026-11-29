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

printf '%-62s %s\n' "Files that call useFileStore() (goal 0)" "$(src_files 'useFileStore\(\)' | wc -l | tr -d ' ')"
printf '%-62s %s\n' "Files that call fileStore.<method> directly (goal 0)" "$(src_files "fileStore\.($METHODS)" | outside_data | wc -l | tr -d ' ')"
printf '%-62s %s\n' "Direct fileStore.<method> calls (goal 0)" "$(src -n "fileStore\.($METHODS)" | outside_data | wc -l | tr -d ' ')"
printf '%-62s %s\n' "Data-event dispatch or listener lines (goal 0)" "$(src -n "(dispatchEvent|addEventListener|removeEventListener)\(.*($EVENTS)|new (Custom)?Event\('($EVENTS)'" | wc -l | tr -d ' ')"
printf '%-62s %s\n' "Data path literal lines outside layer 1 (goal 0)" "$(src -n "'(profile|accounts|goals|allocation|leverage|fi-simulations|savings-tracker-overrides|paydown-loans)\.json'|['\`\"](balances|transactions|budget|taxes)/" | outside_data | grep -v '^src/data/format/paths.ts' | wc -l | tr -d ' ')"
printf '%-62s %s\n' "src/data/legacy/ files, bridges (goal 0)" "$(ls src/data/legacy 2>/dev/null | wc -l | tr -d ' ')"
