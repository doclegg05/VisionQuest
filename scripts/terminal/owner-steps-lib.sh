# Helpers for scripts/terminal/owner-steps.sh, sourced by it after the wizard
# library. Not run on its own. They read answers from the keyboard, show and
# run commands, write the evidence and resume files, and watch GitHub runs.
#
# Same rules as the main script: nothing here asks for, reads, stores or
# prints a secret, and nothing reads an env file or connects to a database.
# Typed facts that look like a password or an address are refused unsaved.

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

# A typed fact must not look like a password, key, address or connection
# string. Refused answers are never echoed or saved.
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

# ask_fact VAR "question": a short typed answer, such as a region name.
ask_fact() {
  local _var="$1" _reply=""
  printf '\n  %s%s%s\n' "$BOLD" "$2" "$RESET"
  note "Type a short answer, like a place name. Never type a password or an address here."
  if [ "$DRY_RUN" = 1 ]; then printf -v "$_var" '%s' "(your answer)"; return 0; fi
  while :; do
    printf '  Your answer: '
    read_answer _reply
    if [ -n "$_reply" ] && ! looks_secret "$_reply"; then
      printf -v "$_var" '%s' "$_reply"; return 0
    fi
    warn "That answer was not saved. It was empty or too long, or it looked like a password or an address."
    say "Type only the short name you see on the screen, for example: Oregon"
  done
}

# ask_name VAR "question": the NAME of a setting, never its value.
ask_name() {
  local _var="$1" _reply=""
  printf '\n  %s%s%s\n' "$BOLD" "$2" "$RESET"
  if [ "$DRY_RUN" = 1 ]; then printf -v "$_var" '%s' "SETTING_NAME"; return 0; fi
  while :; do
    printf '  Setting name: '
    read_answer _reply
    if [[ "$_reply" =~ ^[A-Z][A-Z0-9_]{1,63}$ ]]; then
      printf -v "$_var" '%s' "$_reply"; return 0
    fi
    warn "That was not saved. Type only the name: capital letters and underscores, like ADMIN_DATABASE_URL."
  done
}

wait_enter() {
  local _x=""
  printf '\n  %s ' "$1"
  if [ "$DRY_RUN" = 1 ]; then printf '\n'; return 0; fi
  read_answer _x
}

# ── Showing and running commands ──────────────────────────────────────────

show_cmd() { printf '  %sCommand:%s %s\n' "$BOLD" "$RESET" "$1"; }
dry_note() { printf '  %s(dry run: not run)%s\n' "$DIM" "$RESET"; }

go_to() {
  if [ "$DRY_RUN" = 1 ]; then printf '  Would open: %s\n' "$1"; return 0; fi
  open_url "$1"
}

gh_ready() {
  show_cmd "gh auth status"
  if [ "$DRY_RUN" = 1 ]; then dry_note; return 0; fi
  gh auth status >/dev/null 2>&1 && return 0
  warn "The gh program is not signed in to GitHub."
  say "Open a second terminal window, run the command below, follow its steps, then come back:"
  show_cmd "gh auth login"
  return 1
}

# ── Evidence and resume state ─────────────────────────────────────────────

today() { date +%Y-%m-%d; }
clean_cell() { printf '%s' "$1" | tr '|\n\r' '/  '; }

write_evidence_header() {
  cat > "$EVIDENCE_FILE" <<EOF
# Owner steps evidence

Written by scripts/terminal/owner-steps.sh. Each Check is the exact row name in
$CHECKLIST, and Result uses that file's words, so a row copies straight across.
When a Check appears twice, the later row is the current one. Nothing here is a
password, key, connection string or student detail.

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

# Maps a 1/2/3 answer (yes, no, not sure) to a word and a checklist result.
answer_word() { case "$1" in 1) echo yes ;; 2) echo no ;; *) echo "not sure" ;; esac; }
answer_result() { case "$1" in 1) echo verified ;; 2) echo failed ;; *) echo unavailable ;; esac; }

# ── GitHub runs (OW2, OW3) ────────────────────────────────────────────────

# Sets LAST_RUN_ID to the newest run of a workflow, before a new one starts.
latest_run_id() {
  LAST_RUN_ID=""
  show_cmd "gh run list --workflow \"$1\" --repo $REPO --limit 1 --json databaseId"
  if [ "$DRY_RUN" = 1 ]; then dry_note; return 0; fi
  LAST_RUN_ID=$(gh run list --workflow "$1" --repo "$REPO" --limit 1 --json databaseId \
    --jq '.[0].databaseId // ""' 2>/dev/null) || LAST_RUN_ID=""
}

dispatch_and_watch() {
  local wf="$1" row="$2"
  say ""
  say "To prove it works, the script can start a $wf run on GitHub now."
  say "It starts a test run only. It does not change the live website."
  show_cmd "gh workflow run \"$wf\" --repo $REPO"
  if ! ask_yes_no "Start the $wf run now?"; then
    say "Okay. The script offers the run again next time."
    return 0
  fi
  gh_ready || return 0
  latest_run_id "$wf"
  if [ "$DRY_RUN" = 1 ]; then
    printf '  Would run: gh workflow run "%s" --repo %s\n' "$wf" "$REPO"
  elif ! gh workflow run "$wf" --repo "$REPO"; then
    warn "GitHub did not start the run."
    record "$row" failed "gh workflow run $wf did not start"
    return 0
  fi
  watch_run "$wf" "$row" "$LAST_RUN_ID"
}

# Polls only when Britt presses Enter, so nothing runs unasked.
watch_run() {
  local wf="$1" row="$2" before="$3" reply="" line id status conclusion event
  say "GitHub is running it now. It can take a while, sometimes half an hour."
  show_cmd "gh run list --workflow \"$wf\" --repo $REPO --limit 1 --json databaseId,status,conclusion,event"
  if [ "$DRY_RUN" = 1 ]; then
    dry_note
    printf '  Would record: %s -> verified when the run says success\n' "$row"
    STEP_COMPLETE=1
    return 0
  fi
  while :; do
    printf '\n  Press Enter to check on the run. Type s to stop checking for now: '
    read_answer reply
    case "$reply" in s|S) say "Okay. Run this script again later to check."; return 0 ;; esac
    line=$(gh run list --workflow "$wf" --repo "$REPO" --limit 1 --json databaseId,status,conclusion,event \
      --jq '.[0] | [(.databaseId | tostring), .status, (.conclusion // ""), .event] | join("|")' 2>/dev/null) || line=""
    IFS='|' read -r id status conclusion event <<< "$line" || true
    if [ -z "$id" ] || [ "$id" = "$before" ] || [ "$event" != "workflow_dispatch" ]; then
      say "GitHub does not show the new run yet. Wait a minute, then check again."
    elif [ "$status" != "completed" ]; then
      say "Still running. GitHub says: $(clean_cell "$status")."
    else
      finish_run "$wf" "$row" "$id" "$(clean_cell "$conclusion")"
      return 0
    fi
  done
}

finish_run() {
  if [ "$4" = "success" ]; then
    record "$2" verified "$1 run $3 finished: success"
    STEP_COMPLETE=1
    return 0
  fi
  record "$2" failed "$1 run $3 finished: $4"
  say "To see what went wrong, open https://github.com/$REPO/actions/runs/$3"
  say "Or tell the Claude session the run number: $3"
}

