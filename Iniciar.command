#!/bin/bash
cd "$(dirname "$0")" || exit 1
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null 2>&1; then
  echo "Instale Node.js 24 ou superior e tente novamente."
  exit 1
fi
exec node local/iniciar.mjs
