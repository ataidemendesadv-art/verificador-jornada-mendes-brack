# Mendes & Brack — Verificador de Jornada e Calculadora Trabalhista

Aplicação 100% client-side (React, TypeScript, Vite, Tailwind CSS, Lucide). Nenhum dado sai do navegador.

## Uso

    npm install
    npm run dev      # desenvolvimento
    npm test         # 11 testes do motor (incluídos os 7 casos obrigatórios)
    npm run build    # gera dist/index.html, arquivo único e autossuficiente

O `dist/index.html` pode ser aberto diretamente ou publicado em qualquer hospedagem estática gratuita.

## Publicação

O site no ar é o arquivo `docs/index.html`, servido pelo GitHub Pages (Settings > Pages > branch `main`, pasta `/docs`).
Para atualizar o site: `npm run build` e copie `dist/index.html` para `docs/index.html`.

## Onde editar

- `src/config/office.ts`: dados do escritório (OAB, WhatsApp, e-mail, site, cidade) e teto do RGPS.
- `src/engine/laborRules.ts`: fases legais (`PHASES`), limites, divisores e regras de conformidade.
- `src/engine/financialCalculator.ts`: verbas, reflexos e memória de cálculo.
- `src/engine/presets.ts`: escalas prontas.
- `src/engine/engine.test.ts`: casos de teste.
