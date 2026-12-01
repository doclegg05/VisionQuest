# Helpers for scripts/terminal/owner-steps.sh, sourced by it after the wizard
# library. Not run on its own. They read answers from the keyboard, show
# commands, and write the evidence and resume files.
#
# Same rules as the main script: nothing here asks for, reads, stores or
# prints a secret, and nothing reads an env file or connects to a database.
# Typed answers are limited to a short region name, and anything that looks
# like a password or an address is refused unsaved.

# ── Reading answers ───────────────────────────────────────────────────────

# read_answer VAR: one line from the keyboard. When input ends, stop.
read_answer() {
  local _line=""
  if ! IFS= read -r _line && [ -z "$_line" ]; then
    printf '\n'
    say "Input ended. Your progress is saved. Run the same command to pick up here."
    exit 3
  fi
  printf -v "$1" '%s' "$_line"
}

# ask_choice VAR "question" option...: sets VAR to the number picked.
ask_choice() {
  local _var="$1" _q="$2" _i=1 _n _opt _reply=""
  shift 2
  _n=$#
  printf '\n  %s%s%s\n' "$BOLD" "$_q" "$RESET"
  for _opt in "$@"; do printf '    %s) %s\n' "$_i" "$_opt"; _i=$((_i + 1)); done
  if [ "$DRY_RUN" = 1 ]; then printf -v "$_var" '1'; return 0; fi
  while :; do
    printf '  Type a number from 1 to %s, then press Enter: ' "$_n"
    read_answer _reply
    case "$_reply" in
      ''|*[!0-9]*) ;;
      *) if [ "$_reply" -ge 1 ] && [ "$_reply" -le "$_n" ]; then
           printf -v "$_var" '%s' "$_reply"; return 0
         fi ;;
    esac
    say "Please type just the number."
  done
}

# ask_yes_no "question": success on yes.
ask_yes_no() {
  local _reply=""
  printf '\n  %s%s%s [y/n] ' "$BOLD" "$1" "$RESET"
  if [ "$DRY_RUN" = 1 ]; then printf '(dry run: shows what happens after y)\n'; return 0; fi
  while :; do
    read_answer _reply
    case "$_reply" in
      y|Y|yes|Yes|YES) return 0 ;;
      n|N|no|No|NO) return 1 ;;
    esac
    printf '  Please type y for yes or n for no: '
  done
}

# Text that looks like a password, key, address or connection string.
looks_secret() {
  local lower
  lower=$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]')
  case "$lower" in
    *://*|*@*|*=*|*'|'*|*password*|*passwd*|*postgres*|*secret*|*token*) return 0 ;;
  esac
  [ "${#1}" -gt 60 ] && return 0
  printf '%s' "$1" | grep -Eq '[^[:space:]]{25,}' && return 0
  return 1
}

# ask_other VAR: a short typed name, only when no listed choice fits.
ask_other() {
  local _var="$1" _reply=""
  say "Type only the region name shown on the page."
  note "Use only letters, numbers, spaces and hyphens, up to 24 characters."
  while :; do
    printf '  Region name: '
    read_answer _reply
    if looks_secret "$_reply"; then
      warn "That was not saved. It looked like a password or an address."
    elif [[ "$_reply" =~ ^[A-Za-z0-9\ -]{1,24}$ ]]; then
      printf -v "$_var" '%s' "$_reply"
      return 0
    else
      warn "That was not saved. Use only letters, numbers, spaces and hyphens, up to 24 characters."
    fi
  done
}

# ask_region VAR "question" region...: a numbered list with "Other" last.
ask_region() {
  local _var="$1" _q="$2" _pick=""
  shift 2
  ask_choice _pick "$_q" "$@" "Other (type it)"
  if [ "$DRY_RUN" = 1 ]; then printf -v "$_var" '%s' "$1"; return 0; fi
  if [ "$_pick" -gt $# ]; then ask_other "$_var"; return 0; fi
  printf -v "$_var" '%s' "${!_pick}"
}

# ask_commit VAR "question": a short commit code, letters a to f and digits.
ask_commit() {
  local _var="$1" _reply=""
  printf '\n  %s%s%s\n' "$BOLD" "$2" "$RESET"
  if [ "$DRY_RUN" = 1 ]; then printf -v "$_var" '%s' "abc1234"; return 0; fi
  while :; do
    printf '  Commit: '
    read_answer _reply
    _reply=$(printf '%s' "$_reply" | tr '[:upper:]' '[:lower:]')
    if [[ "$_reply" =~ ^[0-9a-f]{7,40}$ ]]; then
      printf -v "$_var" '%s' "$_reply"
      return 0
    fi
    warn "That was not saved. A commit code has 7 or more letters (a to f) and numbers, like 65438f4."
  done
}

wait_enter() {
  local _x=""
  printf '\n  %s ' "$1"
  if [ "$DRY_RUN" = 1 ]; then printf '\n'; return 0; fi
  read_answer _x
}

# ── Showing commands and stopping ─────────────────────────────────────────

show_cmd() { printf '  %sCommand:%s %s\n' "$BOLD" "$RESET" "$1"; }
dry_note() { printf '  %s(dry run: not run)%s\n' "$DIM" "$RESET"; }

go_to() {
  if [ "$DRY_RUN" = 1 ]; then printf '  Would open: %s\n' "$1"; return 0; fi
  open_url "$1"
}

# stop_for_session "what to bring back": ends a step safely.
stop_for_session() {
  say ""
  warn "Stop here. Do not deploy."
  say "$1"
  note "Leave out any password, key or address."
}

# ── Evidence and resume state ─────────────────────────────────────────────

today() { date +%Y-%m-%d; }
clean_cell() { printf '%s' "$1" | tr '|\n\r' '/  '; }

write_evidence_header() {
  cat > "$EVIDENCE_FILE" <<EOF
# Owner steps evidence

Written by scripts/terminal/owner-steps.sh, one sentence per line.
It holds the owner's answers: dates, results, region names, commit codes and yes-or-no facts.
Each Check is the exact row name in $CHECKLIST, and Result uses that file's words.
The one exception is "OW1 uptime check", which has no row in that file.
When a Check appears twice, the later row is the current one.
The script never asks for a password, key, connection string or student detail.
A region name typed under "Other" is refused when it looks like a password or an address.
Typed answers are not checked beyond their shape, so read them before copying.

| Check | Date | Result | Next action |
| --- | --- | --- | --- |
EOF
}

# record "checklist row" result "short fact": append one evidence row.
record() {
  local check="$1" result="$2" detail
  detail=$(clean_cell "$3")
  if [ "$DRY_RUN" = 1 ]; then
    printf '  Would record: %s -> %s (%s)\n' "$check" "$result" "$detail"
    return 0
  fi
  mkdir -p "$OUT_DIR"
  [ -f "$EVIDENCE_FILE" ] || write_evidence_header
  printf '| %s | %s | %s | %s |\n' "$(clean_cell "$check")" "$(today)" "$result" "$detail" >> "$EVIDENCE_FILE"
  printf '  %s✓ recorded%s %s: %s\n' "$GREEN" "$RESET" "$check" "$result"
}

step_done_date() {
  [ -f "$STATE_FILE" ] || return 1
  awk -F'\t' -v id="$1" '$1 == id && $2 == "done" { d = $3 } END { if (d == "") exit 1; print d }' "$STATE_FILE"
}

mark_done() {
  if [ "$DRY_RUN" = 1 ]; then printf '  Would mark %s done in %s\n' "$1" "$STATE_FILE"; return 0; fi
  mkdir -p "$OUT_DIR"
  printf '%s\tdone\t%s\n' "$1" "$(today)" >> "$STATE_FILE"
}

# evidence_has "checklist row": success when a row with that Check is recorded.
evidence_has() {
  [ -f "$EVIDENCE_FILE" ] && grep -qF "| $1 |" "$EVIDENCE_FILE"
}

# Maps a 1/2/3 answer (yes, no, not sure) to a word.
answer_word() { case "$1" in 1) echo yes ;; 2) echo no ;; *) echo "not sure" ;; esac; }

# Counts migration folders in a list of changed paths under prisma/migrations.
count_migrations() {
  awk -F/ 'NF >= 3 && $3 != "" { seen[$3] = 1 } END { n = 0; for (k in seen) n++; print n }'
}
