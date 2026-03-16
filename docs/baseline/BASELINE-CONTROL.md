# Control de baseline, estructura y estado estable

Esta baseline documenta el estado estable vigente despues del cierre completo de la iteracion visual integral.

Fecha de actualizacion: 16 de marzo de 2026.
Objetivo: congelar el contexto tecnico y operativo de la UI ya mergeada y desplegada para que funcione como referencia estable vigente.

## Referencia estable vigente
- Rama estable vigente: `claude/ui-mejora-frontend-01`.
- PR consolidado: `#1`.
- Rama head integrada en esa baseline: `codex/ui-iteracion-visual-global-01`.
- Commit de merge de referencia: `9a1585e166796f0a78a2f589105e28f2a0492a8a`.
- `main` no forma parte de esta baseline y no debe usarse como referencia para esta linea de trabajo.

## Estado del deploy
- Deploy posterior al merge: exitoso.
- Proveedor: Vercel.
- Estado reportado por GitHub para el commit de merge: `Vercel = success`.
- Descripcion reportada: `Deployment has completed`.
- URL de despliegue asociada al commit de merge:
  - `https://vercel.com/juanhernandezrojas565-8888s-projects/bcv/H2or6ne9Kn8W2gihaWFnBZSmEGey`

## Estructura general de archivos
- `index.html`: shell completo de la interfaz.
- `styles.css`: sistema visual, layout, responsive y temas.
- `app.js`: logica del frontend y estado de presentacion.
- `api/bcv-rate.js`: endpoint serverless para BCV con fallback.
- `api/binance-p2p.js`: endpoint serverless para Binance P2P.
- `local_server.py` y `run-local.ps1`: servidor local para desarrollo y validacion manual.
- `tests/core-load-regression.test.mjs` y `tests/helpers/pulso-app-harness.mjs`: regresion de carga core y convertidor.
- `output/playwright/`: evidencia visual y validaciones manuales.
- `.vercel/project.json` y `vercel.json`: vinculo de proyecto y reglas de cache.
- `PulsoCambiario.exe`, `launcher.cs`, `abrir_pulso.bat`, `abrir_pulso_sin_consola.vbs` y `cerrar_pulso.bat`: launcher Windows para abrir la app local.

## Assets y versionado relevante
- `styles.css` se referencia como `styles.css?v=20260315-7`.
- `app.js` se referencia como `app.js?v=20260315-1`.
- Dependencias externas actuales: Google Fonts, `Chart.js@4.4.6` por jsDelivr y Vercel Insights.
- El favicon y varios iconos de UI siguen siendo SVG inline.
- La evidencia mas util para esta baseline sigue concentrada en `output/playwright/`.
- El proyecto Vercel asociado es `bcv`.

## Riesgos de cambio sobre esta baseline
- `styles.css` concentra casi todo el lenguaje visual; cambios aislados pueden romper consistencia global en desktop y mobile.
- `app.js` depende de IDs concretos definidos en `index.html`; renombrar o mover markup puede romper modulos completos.
- El flujo de refresh y polling esta cerrado sobre el estado actual; tocar esa ruta sin pruebas puede reintroducir regresiones.
- La app usa `localStorage` para historico y tema; cambiar claves o formato puede generar incompatibilidades con sesiones existentes.
- La logica de tasas vive en `api/` y tambien en `local_server.py`; editar solo un lado puede desalinear preview local y deploy.
- La baseline visual vigente ya fue mergeada y desplegada; cualquier iteracion nueva debe tratarse como una nueva capa de trabajo, no como una extension informal de esta baseline.

## Criterio operativo
Esta documentacion reemplaza la baseline anterior y debe considerarse la referencia de control vigente para cualquier trabajo posterior de UI en la linea `claude/ui-mejora-frontend-01`.
