# Baseline UI aprobada

Esta baseline documenta el estado actual del workspace en disco al momento de la inspeccion, no necesariamente el ultimo commit limpio.

Fecha de inspeccion: 15 de marzo de 2026.
Estado documentado: version UI final aprobada observada en el workspace actual.
Rama de trabajo a respetar: `claude/ui-mejora-frontend-01`.

## Resumen
Pulso Cambiario es una aplicacion web de una sola pagina con layout tipo dashboard para comparar la tasa oficial BCV contra Binance P2P USDT/VES.
La jerarquia actual esta pensada para leer primero las tasas, luego convertir montos, luego ver la brecha, despues el historico y finalmente los modulos de escenarios e indicadores.
La misma composicion se conserva en desktop y mobile; no existe una version movil diferente, sino una adaptacion responsive del mismo tablero.

## Estado actual de la UI
1. Topbar con marca "Pulso Cambiario", sello "EN VIVO", timestamp global, boton de refresh manual y toggle de tema.
2. Bloque principal de mercado con dos tarjetas espejo: BCV oficial en azul y Binance P2P en amarillo. Ambas muestran tasa principal, variacion textual, sparkline y pie de actualizacion.
3. Convertidor bidireccional USDT ↔ VES con input principal, presets rapidos, boton swap y comparacion simultanea de resultado BCV vs Binance.
4. Bloque de brecha de mercado con cifra destacada, porcentaje, nivel cualitativo y marcador visual sobre una escala.
5. Historico de mercado con selector de periodo `1H`, `6H`, `12H`, `24H` y `7D`, mas dos graficos: comparativo principal y area de spread.
6. Escenarios estimados con cuatro horizontes visibles: `1H`, `6H`, `12H` y `24H`.
7. Dos tarjetas de indicadores tecnicos, una para BCV y otra para Binance, con momentum, fuerza, volatilidad, soporte y resistencia.
8. Resumen automatico del mercado con badge de confiabilidad, bullets descriptivos y disclaimer legal.
9. Footer minimo de metodologia y copyright.

## Piezas principales de frontend
- `index.html` define toda la composicion de la interfaz y los IDs sobre los que se monta la logica.
- `styles.css` concentra el sistema visual completo: tokens, layout, estados, responsive y temas.
- `app.js` maneja estado global, polling, refresh manual, convertidor, historico, charts, escenarios e indicadores.
- No hay framework frontend ni build step. La UI funciona con DOM directo y JavaScript vanilla.
- `Chart.js` se carga por CDN para los dos graficos principales.
- El navegador persiste el tema y el historico usando `localStorage`.
- Existe soporte JS para enlaces `.sidebar-link`, pero la UI aprobada actual no renderiza un sidebar visible; hoy ese comportamiento queda inactivo.

## Decisiones visuales actuales
- Lenguaje visual "liquid glass" con paneles translucidos, blur fuerte, bordes suaves y brillos especulares.
- Tipografia principal `Plus Jakarta Sans`.
- Tipografia numerica y de metricas `JetBrains Mono`.
- Codigo de color consistente: BCV azul, Binance amarillo, positivo verde y alerta o negativo rojo.
- Jerarquia orientada a datos: numeros grandes y monoespaciados como primer nivel de lectura.
- Tema claro por defecto en primera carga y tema oscuro con toggle persistente.
- Responsive conservador: refluye verticalmente, pero mantiene la misma historia visual y el mismo orden de modulos.
