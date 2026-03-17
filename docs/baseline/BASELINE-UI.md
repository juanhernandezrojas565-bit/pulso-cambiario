# Baseline UI vigente

Esta baseline documenta la UI estable vigente ya mergeada y desplegada.

Fecha de actualizacion: 16 de marzo de 2026.
Rama estable vigente: `claude/ui-mejora-frontend-01`.
Commit de merge de referencia: `9a1585e166796f0a78a2f589105e28f2a0492a8a`.
PR consolidado: `#1`.
Estado del deploy posterior al merge: exitoso en Vercel.

## Resumen
Pulso Cambiario mantiene una app web de una sola pagina con layout tipo dashboard para comparar la tasa oficial BCV frente a Binance P2P USDT/VES.
La composicion general no cambio de producto: primero se leen las tasas, luego el convertidor, despues la brecha, el historico y finalmente los modulos de escenarios, tecnicos y resumen.
La baseline vigente consolida una evolucion visual integral del mismo tablero, no un rediseño estructural.

## Direccion visual consolidada
- Fondo base real en light: `#FFFFFF`.
- Fondo base real en dark: `#000000`.
- Glass muy sutil y controlado, con menos blur, menos halo y menos protagonismo decorativo.
- Menos chrome visual: menos bordes, menos capsulas, menos chips visibles y menos sensacion de panel dentro de panel.
- Jerarquia mas centrada en el dato: cifras principales mas protagonistas y textos auxiliares, timestamps y disclaimers mas silenciosos.
- Escala general mas compacta en desktop y mejor tension visual entre bloques.
- Separacion superior corregida entre hero/topbar y el bloque principal de tasas.
- Semantica cromatica preservada: BCV azul, Binance amarillo, positivo verde y negativo o alerta rojo.

## Estado actual de la UI
1. Topbar con marca "Pulso Cambiario", sello "EN VIVO", timestamp global, refresh manual y toggle de tema.
2. Bloque principal de mercado con dos paneles espejo: BCV oficial y Binance P2P, ambos con tasa principal, variacion, sparkline y pie de actualizacion.
3. Convertidor bidireccional USDT <-> VES con input principal, presets rapidos, swap y comparacion simultanea BCV vs Binance.
4. Bloque de brecha de mercado con cifra destacada, porcentaje, nivel cualitativo y marcador visual.
5. Historico de mercado con selector `1H`, `6H`, `12H`, `24H` y `7D`, mas grafico principal y grafico de spread.
6. Escenarios estimados con cuatro horizontes visibles: `1H`, `6H`, `12H` y `24H`.
7. Dos tarjetas de indicadores tecnicos, una para BCV y otra para Binance, con momentum, fuerza, volatilidad, soporte y resistencia.
8. Resumen automatico del mercado con badge de confiabilidad, bullets descriptivos y disclaimer legal.
9. Footer minimo de metodologia y copyright.

## Piezas principales de frontend
- `index.html` define la composicion de la interfaz y los IDs usados por la logica.
- `styles.css` concentra el sistema visual completo: tokens, layout, temas, responsive y estados visuales.
- `app.js` maneja estado global, refresh, convertidor, historico, charts, escenarios e indicadores.
- No hay framework frontend ni build step; la UI funciona con DOM directo y JavaScript vanilla.
- `Chart.js` sigue cargando por CDN para los dos graficos principales.
- El navegador persiste tema e historico usando `localStorage`.

## Criterio de baseline
Esta baseline reemplaza la baseline visual anterior y debe tomarse como la referencia vigente para cualquier iteracion futura de UI sobre `claude/ui-mejora-frontend-01`.
