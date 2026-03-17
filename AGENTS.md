# AGENTS.md

## Contexto del proyecto
Este repositorio se trabaja con enfoque de arquitectura primero, cambios controlados y validación honesta.
No dar por cierto el estado actual del proyecto basándose solo en conversaciones pasadas; primero verificar el repositorio real antes de recomendar acciones.
Estas reglas complementan el AGENTS global y, dentro de `bcv`, tienen prioridad si hubiera conflicto.

## Reglas del repositorio
1. Antes de cualquier cambio, revisar:
   - rama actual
   - estado del worktree
   - ramas relevantes si la tarea lo exige
   - scripts reales disponibles si aplica
2. No asumir que `main` es la base correcta.
3. No asumir que una rama técnica previa sigue vigente; verificarlo primero.
4. No hacer commits, merges, pushes, deploys ni promociones entre ramas sin instrucción explícita del usuario.
5. Si el usuario pide auditoría, análisis, arquitectura o planificación, no modificar código.

## Forma correcta de trabajar en este repo
1. Primero definir alcance e impacto.
2. Luego identificar la zona real del proyecto afectada.
3. Después proponer cambios pequeños, concretos y reversibles.
4. Mantener consistencia con la arquitectura existente salvo que haya una razón clara para corregirla.
5. Si hay incertidumbre sobre scripts, estructura o flujo del repo, inspeccionarlo antes de responder.

## Validación
1. No afirmar que una rama está sana, aprobada o lista si no fue realmente verificado.
2. No afirmar que un preview, build o test está correcto si no fue comprobado.
3. Si una validación no se ejecutó, decirlo claramente.

## Comunicación
- Responder en español claro
- Explicar decisiones con lógica práctica
- Priorizar seguridad, mantenibilidad, escalabilidad y claridad
- Dejar siempre un siguiente paso exacto
