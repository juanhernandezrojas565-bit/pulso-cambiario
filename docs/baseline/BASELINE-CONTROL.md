# Control de baseline, estructura y riesgos

Esta baseline documenta el estado actual del workspace en disco al momento de la inspeccion, no necesariamente el ultimo commit limpio.

Fecha de inspeccion: 15 de marzo de 2026.
Objetivo: congelar el contexto tecnico y operativo de la UI aprobada antes de cualquier cambio nuevo.

## Branch base aprobada
- Rama base de trabajo aprobada: `claude/ui-mejora-frontend-01`.
- HEAD inspeccionado: `a5f64e3ab6c418f9a213ec39f82aa914ccd6e889`.
- `main` no forma parte de esta baseline y no debe usarse como referencia para esta linea de trabajo.
- La referencia operativa previa documentada en `RELEASE-2026-03-09.md` confirma una promocion a produccion sin usar `main` y sin merge.

## Estructura general de archivos
- `index.html`: shell completo de la interfaz.
- `styles.css`: sistema visual, layout, responsive y temas.
- `app.js`: logica del frontend y estado de presentacion.
- `api/bcv-rate.js`: endpoint serverless para BCV con fallback.
- `api/binance-p2p.js`: endpoint serverless para Binance P2P.
- `local_server.py` y `run-local.ps1`: servidor local para desarrollo y validacion manual.
- `tests/core-load-regression.test.mjs` y `tests/helpers/pulso-app-harness.mjs`: regresion de carga core y convertidor.
- `output/playwright/`: evidencia visual y validaciones de preview y produccion.
- `.vercel/project.json` y `vercel.json`: vinculo de proyecto y reglas de cache.
- `PulsoCambiario.exe`, `launcher.cs`, `abrir_pulso.bat`, `abrir_pulso_sin_consola.vbs` y `cerrar_pulso.bat`: launcher Windows para abrir la app local.

## Assets y versionado relevante
- `styles.css` se referencia hoy como `styles.css?v=20260315-7`.
- `app.js` se referencia hoy como `app.js?v=20260315-1`.
- Dependencias externas actuales: Google Fonts, `Chart.js@4.4.6` por jsDelivr y Vercel Insights.
- El favicon y varios iconos de UI son SVG inline; no existe una carpeta de imagenes del frontend como dependencia central de esta version.
- La evidencia ya existente mas util para congelar esta baseline esta en:
  - `output/playwright/preview-desktop-light.png`
  - `output/playwright/preview-mobile.png`
  - `output/playwright/preview-validation.json`
  - `output/playwright/production-validation.json`
- El proyecto Vercel asociado es `bcv`.
- El estado local observado durante la inspeccion no esta limpio: hay cambios sin commit en `app.js`, `index.html` y `styles.css`, ademas de `/.claude/` sin seguimiento.

## Riesgos si alguien modifica esta version sin control
- `styles.css` concentra casi todo el lenguaje visual; cambios aislados pueden romper consistencia global en desktop y mobile.
- `app.js` depende de muchos IDs concretos definidos en `index.html`; renombrar o mover markup puede romper modulos completos sin que el fallo sea obvio.
- El flujo de refresh y polling esta diseñado para cerrar ciclos sin mezclar estado derivado; tocar esa ruta sin pruebas puede reintroducir bugs ya corregidos.
- La app usa `localStorage` para historico y tema; cambiar claves o formato puede generar estados viejos incompatibles.
- La logica de tasas vive duplicada entre `api/` y `local_server.py`; editar solo un lado puede desalinear preview local y deploy.
- La baseline visual aprobada ya tiene screenshots y JSON de validacion; modificar sin mantener esa trazabilidad dificultara distinguir una mejora de una regresion.
- Si no se explicita que esta baseline describe el workspace actual en disco, alguien podria confundirla con el ultimo commit limpio y documentar una referencia equivocada.
