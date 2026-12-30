#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ -x .tools/runtime/bin/node ]; then
  export PATH="$PWD/.tools/runtime/bin:$PATH"
fi
if [ ! -d node_modules ]; then npm ci; fi
npm run build
exec npm start
