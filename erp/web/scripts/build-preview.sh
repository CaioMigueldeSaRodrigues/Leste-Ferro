#!/usr/bin/env bash
# Prévia estática do ERP para demonstração: sem Supabase, sem rotas de API e sem dados.
# O extrato real NÃO entra aqui nem no repositório: é anexado depois, ao lado do index.html, como extrato.json.
# Uso (na pasta erp/web, depois de npm ci, numa cópia descartável): bash scripts/build-preview.sh  -> preview-out/
set -euo pipefail
rm -rf app/api preview-out out
cat > app/page.tsx <<'TSX'
import ERP from '@/components/erp'
export default function Page(){return <ERP preview/>}
TSX
cat > next.config.mjs <<'JS'
/** @type {import('next').NextConfig} */
export default {output:'export',images:{unoptimized:true},poweredByHeader:false}
JS
NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY= NEXT_TELEMETRY_DISABLED=1 npx next build --webpack
# Caminhos relativos: a prévia é servida de uma pasta qualquer, não da raiz do domínio.
find out -name '*.html' -print0 | xargs -0 sed -i -e 's#"/_next/#"./_next/#g' -e 's#\\"/_next/#\\"./_next/#g' -e "s#'/_next/#'./_next/#g"
find out/_next/static/chunks -name 'webpack-*.js' -print0 | xargs -0 sed -i -e 's#"/_next/"#"./_next/"#g'
find out/_next/static -name '*.css' -print0 | xargs -0 -r sed -i -e 's#url(/_next/static/media/#url(../media/#g'
rm -rf out/404.html out/404 out/_not-found*
mv out preview-out
echo "Prévia gerada em preview-out ($(find preview-out -type f | wc -l) arquivos)"
