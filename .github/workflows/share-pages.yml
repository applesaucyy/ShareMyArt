name: Generar páginas para compartir

on:
  schedule:
    - cron: '*/15 * * * *'   # cada 15 min revisa si hay obras nuevas
  workflow_dispatch:          # botón "Run workflow" para forzarlo a mano
  push:
    paths: ['tools/generate-share-pages.mjs']

permissions:
  contents: write

concurrency:
  group: share-pages
  cancel-in-progress: false

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: npm install --no-save --no-package-lock sharp@0.33.5
      - run: node tools/generate-share-pages.mjs
      - name: Guardar cambios
        run: |
          git config user.name "share-pages-bot"
          git config user.email "actions@users.noreply.github.com"
          git add w og
          git diff --cached --quiet || (git commit -m "Actualizar páginas para compartir" && git push)
