# Source this file from your shell profile:  source ~/code/tarifkern/scripts/ai/deepseek.sh
# Key: DEEPSEEK_API_KEY from the environment, else ~/.config/deepseek/key (chmod 600).
# Never put the key in this file; it is tracked by git.
# Both functions send the code they read to DeepSeek's servers.
# Variables follow DeepSeek's Claude Code integration guide.

_ds_env() {
  if [ -z "${DEEPSEEK_API_KEY:-}" ] && [ -r "$HOME/.config/deepseek/key" ]; then
    DEEPSEEK_API_KEY=$(tr -d '[:space:]' < "$HOME/.config/deepseek/key")
  fi
  if [ -z "${DEEPSEEK_API_KEY:-}" ]; then
    echo "No DeepSeek key: set DEEPSEEK_API_KEY or create ~/.config/deepseek/key." >&2
    return 1
  fi
}

# Bulk or mechanical work on DeepSeek. Usage: ds-claude [claude args...]
ds-claude() {
  _ds_env || return 1
  ANTHROPIC_BASE_URL="https://api.deepseek.com/anthropic" \
  ANTHROPIC_AUTH_TOKEN="$DEEPSEEK_API_KEY" \
  ANTHROPIC_MODEL="deepseek-flash[1m]" \
  ANTHROPIC_DEFAULT_OPUS_MODEL="deepseek-flash[1m]" \
  ANTHROPIC_DEFAULT_SONNET_MODEL="deepseek-flash[1m]" \
  ANTHROPIC_DEFAULT_HAIKU_MODEL="deepseek-flash" \
  CLAUDE_CODE_SUBAGENT_MODEL="deepseek-flash" \
  CLAUDE_CODE_AUTO_COMPACT_WINDOW=786432 \
  claude "$@"
}

# Second-opinion review that has not seen the author's reasoning.
# Usage: git diff main...HEAD | ds-critic
# --restricted removes code-running tools and ignores project hooks.
ds-critic() {
  _ds_env || return 1
  ANTHROPIC_BASE_URL="https://api.deepseek.com/anthropic" \
  ANTHROPIC_AUTH_TOKEN="$DEEPSEEK_API_KEY" \
  ANTHROPIC_MODEL="deepseek-v4-pro[1m]" \
  ANTHROPIC_DEFAULT_OPUS_MODEL="deepseek-v4-pro[1m]" \
  ANTHROPIC_DEFAULT_SONNET_MODEL="deepseek-flash[1m]" \
  ANTHROPIC_DEFAULT_HAIKU_MODEL="deepseek-flash" \
  CLAUDE_CODE_SUBAGENT_MODEL="deepseek-flash" \
  claude -p --no-session-persistence --restricted \
    "${1:-Review this diff as a sceptical senior PHP and distributed-systems engineer. Report only concrete defects: wrong results, validation holes, SQL or concurrency races, layer violations, tests that cannot fail. One finding per line as file:line: problem.}"
}
