# Product Spec — Modo Supermercado (Pure Life Scanner)

Estado: borrador v1 · Autor: Dirección de Producto · Fecha: 2027-01-01
Grounding: `ScanResult` en `src/lib/contracts/schemas.ts`, motor en `src/lib/engine/scoringCore.ts` + `scoring.ts`, UI actual en `SheetContents.tsx`, persistencia en `src/lib/client/history.ts` (IndexedDB `pure-life-scanner`, stores `scans` y `profile`).

---

## 1. Análisis profesionales posibles con datos existentes

Datos ya disponibles por escaneo: `product_identity` (marca, nombre, categoría, barcode, `verified_via`), `nutrition_analysis.per_100_units` (17 nutrientes), `ingredients_audit[]` (rating `beneficial|neutral|caution|harmful`, `regulatory_flags`, `lexicon_id`, evidencia), `global_intelligence` (recalls, estudios, noticias), `nutrition_analysis.red_flags` (`amber|red`), `deterministic_verdict` (`score_0_to_100`, `grade_label` 7 niveles, `headline`, `pros`, `cons`, `better_alternatives_tip`, `score_breakdown`, `profile_flags`, `base_score_0_to_100`, `is_provisional`, `data_completeness`).

Leyenda: ⭐ = de las 6 de mayor valor/impacto. Formato: **Análisis → Entradas → Salida (una línea)**.

### 1.1 Para una PERSONA

1. ⭐ **Alerta de alérgenos/intolerancias** — de `profile_flags.allergenFlags` + `ingredients_audit[].lexicon_id/regulatory_flags` + `label_radiography.warnings_and_storage` (`allergen_contains|may_contain`) → "⛔ Contiene leche — no apto para tu perfil" o "✓ Sin tus alérgenos".
2. ⭐ **Semáforo por objetivo nutricional** (sodio, azúcares añadidos, cafeína, grasas sat, edulcorantes, colorantes) — de `per_100_units` + `profile_flags.strict*` + `nutrition.ts` tiers → chip por objetivo: "Sodio: Alto (620 mg/100 g — supera tu meta)".
3. ⭐ **Mejor alternativa** — de `better_alternatives_tip` + `product_identity.category` + `ingredients_audit[].beneficial` → "Prueba [categoría] con < 5 g de azúcar/100 g" (tip determinista ya existente).
4. **Historial y tendencias** — de store IndexedDB `scans` (máx. 24, `HistoryRecord.result`) → "Tu score medio de bebidas esta semana: 58 (−6 vs. anterior)".
5. **Etiquetas de dieta** — de `ingredients_audit` + `dietaryRestrictions` del perfil → "✓ Apto vegano · ✗ No gluten-free".
6. **Cafeína y estimulantes** — de `label_radiography.warnings_and_storage[kind=caffeine]` + `ingredients_audit` (lexicon cafeína) + `strictCaffeine` → "⚠ 32 mg cafeína/ración — evítalo antes de dormir".
7. **Score adaptado vs. base** — de `score_0_to_100` vs `base_score_0_to_100` + `profile_applied` → "Tu score: 42 (base: 61) — el perfil bajó 19 pts".
8. **Radar de recalls/estudios** — de `global_intelligence.active_recalls` + `deterministic_verdict.grade_label = "Retiro activo"` → "🚨 Retiro activo en algunos países — ver fuentes".

### 1.2 Para una FAMILIA

9. ⭐ **Seguridad infantil** — de `profile_flags.isChild` + `strictSyntheticColors|strictArtificialSweeteners|strictCaffeine` + `caution/harmful` en ingredientes → "⛔ No recomendado para < 12 años: colorante artificial + cafeína".
10. **Equilibrar la canasta** — de scores de todos los productos de la sesión (agregado, ver §2) → "Canasta: 3 de 10 productos en 'Malo/Evitar' — sustituye las golosinas por [alternativa]".
11. **Rotación de categorías** — de `product_identity.category` del historial → "Llevas 5 escaneos de la misma categoría; varía fuente de proteína".
12. **Compras responsables (presupuesto/precio)** — de `product_identity.net_content` (sin precio en schema: marcar "estimado por formato" o desactivar) → "Formato familiar: mejor precio por 100 g".
13. ⭐ **DUA / lectura fácil** — de `grade_label` + `headline` + `pros/cons` → modo "Fácil": un ícono (✓/~/✗), frase de ≤ 8 palabras, sin breakdown.
14. **Bandera por miembro (embarazo/senior)** — de `isPregnant|isSenior` + `red_flags` → "Para el embarazo: revisa sodio y cafeína".

### 1.3 Agregados de canasta (visión supermercado)

15. ⭐ **Puntaje medio de la canasta** — de `deterministic_verdict.score_0_to_100` de cada producto → "Canasta: 64/100 — Bueno" + barra por producto.
16. **% ingredientes beneficiosos** — de `ingredients_audit[].rating` agregado → "38 % ingredientes beneficiosos (media de 12 productos)".
17. **Top aditivos/ingredientes problemáticos** — de `ingredients_audit[rating=caution|harmful]` agrupados por `lexicon_id` → "Más repetido: colorante amarillo ocaso 110 (aparece en 5 productos)".
18. ⭐ **Banderas por miembro** — de `profile_flags` por producto × asignación persona → "Para Ana (alergia leche): 2 productos con riesgo".
19. **Costo aprox. (si hay dato)** — desactivado por defecto; solo con `net_content` + price manual opcional → "≈ $12.400 (estimado, no incluido en el score)".
20. **Diversidad de categoría** — de `product_identity.category` → "4 categorías distintas; evita repetir ultraprocesados de la misma línea".

**Las 6 de mayor valor/impacto (⭐): #1 alérgenos, #2 semáforo por objetivo, #3 mejor alternativa, #9 seguridad infantil, #13 modo lectura fácil, #15 puntaje medio de canasta.** Justificación: son las que más cambian una decisión de compra en el punto de venta con datos que ya existen en `ScanResult` sin trabajo nuevo de ingesta.

---

## 2. Modo Supermercado — UI/flujo

### 2.1 Entrada
- Botón persistente en `HomeView`: **"🛒 Modo supermercado"** (destacado sobre BottomNav).
- Al entrar pide (una vez, no bloqueante): "¿Para quién?" → chips `Personal · Familia · Ambos` y, si Familia, selección rápida de miembros ya creados en perfiles (§3).
- Cabecera del modo muestra: `Canasta #N · X productos · Puntaje —`.

### 2.2 Escaneo en secuencia
1. Cámara abre con `ScanOverlay` existente (misma captura de barcode + foto).
2. Al recibir `ScanResult`: en vez de abrir el Sheet completo, se muestra un **mini-veredicto compacto** (score grande + grade + 1 bandera roja si existe) con botones: `+ Añadir a canasta (auto) · Ver detalle · Saltar`.
3. Si `scan_quality.needs_additional_photo = true` o `data_completeness < 0.5`, avisa "Foto insuficiente — reintentar" pero permite añadir igualmente (marcado "datos parciales").
4. Si `grade_label = "Retiro activo"` o hay `red_flags` severity `red` → toast rojo "⛔ Revisar antes de llevar" + confirmación.
5. Duplicados: mismo barcode en la misma canasta → "Ya está en la canasta" (contador, no doble registro).

### 2.3 Canasta
- Estructura local `BasketRecord { id, createdAt, target: "personal"|"family"|"both", members: string[], items: BasketItem[] }`, `BasketItem { historyId, product_identity, score, grade, flagsByMember, assignedTo }`.
- Vista "Mi canasta": lista con thumb (`HistoryRecord.thumb`), nombre, chip de score/grade, íconos de bandera; tocar abre el Sheet existente (reusa `SheetContents`).
- Asignación por producto: selector `Personal · Miembro X · Ambos` por ítem (default = target de la canasta).
- Al cerrar la canasta: resumen (§2.4) + botón "Guardar canasta" (IndexedDB) y "Compartir resumen" (texto plano, sin datos personales: solo productos, scores y banderas — sin perfil).

### 2.4 Resumen agregado (pantalla final)
Mostrar exactamente:
- **Puntaje medio**: "Canasta: 64/100 · Bueno" (media de `score_0_to_100`, ignora `is_provisional`).
- **Distribución**: barras `Excelente/Bueno/Regular/Malo/Evitar` con conteos.
- **% ingredientes beneficiosos** agregado y **top 3 aditivos** repetidos (conteo de `caution|harmful` por `lexicon_id`).
- **Banderas por miembro**: "Ana (leche): 2 ⛔ · Luis (niño, sin colorantes): 1 ⚠".
- **Recomendación de sustitución**: usar `better_alternatives_tip` del peor producto de cada categoría.
- **Confianza**: "Basado en N escaneos · completitud media X %" (de `data_completeness`).

### 2.5 Persistencia (todo en el dispositivo, cero servidor)
- Extender IndexedDB `pure-life-scanner` a `DB_VERSION = 3` con store `baskets` (`keyPath: "id"`, máx. 10 canastas, FIFO como `scans`).
- Cada ítem referencia el `HistoryRecord.id` del store `scans` (ya persiste 24); la canasta guarda copia desnormalizada de score/grade/flags para sobrevivir a la rotación del historial.
- Nada sale del dispositivo: el pipeline `/api/scan` solo recibe imagen/barcode del producto (§4); perfiles y canastas nunca se envían.

---

## 3. Perfiles (formación independiente)

### 3.1 Perfil PERSONAL (extiende `UserHealthProfile`, schema v1 existente)
Campos a pedir (en onboarding, saltables):
- `ageBracket` (select: 0-3, 4-12, 13-17, 18-64, 65+).
- `conditions` (multi: hipertensión, diabetes, resistencia a insulina, celiaquía, embarazo, enfermedad renal).
- `allergens` (texto libre + chips sugeridos: leche, huevo, gluten, frutos secos, soja, pescado, marisco, sésamo).
- `goals` (multi: pérdida de peso, rendimiento, control glucémico, salud cardíaca, embarazo, bienestar general).
- Metas estrictas (nuevos toggles mapeados a `ProfileRuleFlags`): `strictSodium`, `strictAddedSugar`, `strictRefinedCarbs`, `strictCaffeine`, `strictArtificialSweeteners`, `strictSyntheticColors`.

Uso en el análisis (ya cableado en `evaluateScore`): `allergenFlags` → penalización/override por ingrediente presente; `strict*` → tier más severo de los de `nutrition.ts`; `isChild/isSenior/isPregnant` → reglas de cap y avisos; `goalPostWorkout` → bonus de proteína.

Estilo de personalización (personal):
- **Tono**: directo, en segunda persona, orientado a decisión ("Evítalo hoy", no "podría no ser recomendable").
- **Densidad**: alta por defecto (score + breakdown colapsable + 17 nutrientes); "Ver todo" para el panel completo.
- **Acento**: verde `#2E7D5B` cuando perfil = bienestar general; ámbar si hay `strict*` activos (señal de vigilancia).

### 3.2 Perfil FAMILIAR (nuevo `FamilyProfile`, store `profile`, clave `family_profile`)
Campos:
- `members[]`: `{ id, nickname, ageBracket, allergens[], conditions[], goals[], strict flags }` — edades como `ageBracket` del schema, sin fecha exacta (privacidad).
- `householdGoals[]`: p. ej. `reduced_sugar_household`, `no_additives_kids`.
- Opción "Modo lectura fácil (DUA)": toggle global de la familia.

Uso en el análisis: cada producto se evalúa contra **cada miembro** (mismo motor `evaluateScoreCore`, N pasadas deterministas, sin LLM); `profile_flags` por miembro alimenta las "banderas por miembro" del resumen; `isChild` de cualquier miembro activa reglas de seguridad infantil para toda la canasta.

Estilo de personalización (familiar):
- **Tono**: protector y práctico, dirígete al cuidador ("Para tu hija de 6 años: evita este colorante").
- **Densidad**: baja en tarjetas, detalle bajo demanda; en modo DUA: solo ícono ✓/~/✗ + palabra ("Sí / A veces / Mejor no") y fuente grande.
- **Acento**: azul `#2F6FED` para Familia; miembros con bandera roja muestran su color propio en la lista.

### 3.3 Ambos
- Se activa el perfil personal por defecto y la canasta permite asignar ítems a miembros; el resumen compara "tu puntaje" vs "el de la familia" (dos barras).
- Regla de conflicto: la alerta más severa entre todos los destinatarios gana (nunca mostrar ✓ si algún miembro tiene bandera roja).

---

## 4. Privacidad y confianza

**Se guarda solo en el dispositivo (IndexedDB/localStorage):** perfil personal y familiar completo, canastas, historial de 24 escaneos con thumbs, idioma y tema. Nunca sale del dispositivo; se borra con "Borrar todos mis datos" (ya existe `clearHistory`; añadir `clearBaskets` + `clearProfile`).

**Se envía anónimo al servidor (`/api/scan`):** únicamente la imagen/barcode del producto para extraer identidad, nutrition facts, ingredientes y radar público (OpenFoodFacts/OpenFDA/lexicon). No se envían nombre, edad, alergias, condiciones ni historial: el perfil se aplica **localmente** en el motor determinista (`evaluateScore` recibe `profileFlags` sin identificar a la persona).

**3 mensajes reassuradores (copy listo):**
1. En el onboarding de perfil: "🔒 Tus datos de salud viven solo en este teléfono. No tienen cuenta, no tienen nombre, y nunca se envían a ningún servidor."
2. En la primera pantalla del Modo supermercado: "🛒 Escaneas productos, no personas. Al servidor solo le llega la foto de la etiqueta para leerla."
3. En Ajustes → Privacidad: "🗑️ Un toque y se borra todo: historial, canastas y perfiles. Borra la app y no queda nada."

---

## Resumen — 6 decisiones más importantes

1. **Reutilizar `ScanResult` tal cual**: todos los análisis (§1) salen de campos existentes (`score_0_to_100`, `ingredients_audit[].rating`, `profile_flags`, `better_alternatives_tip`); cero trabajo nuevo de ingesta.
2. **Las 6 funciones estrella**: alérgenos, semáforo por objetivo, mejor alternativa, seguridad infantil, modo lectura fácil (DUA) y puntaje medio de canasta.
3. **Canasta como entidad local nueva** (store IndexedDB `baskets`, versión 3), referenciando el historial de 24 escaneos, con copia desnormalizada de score/flags.
4. **Perfil familiar = N pasadas deterministas** del mismo motor por miembro (alias `evaluateScoreCore`), con regla "la alerta más severa gana" y asignación por producto (`Personal · Miembro · Ambos`).
5. **Privacidad como diferenciador**: perfil y canastas 100 % en el dispositivo; al servidor solo imagen/barcode anónimo; 3 mensajes de confianza fijos y botón de borrado total.
6. **Personalización visual por perfil**: tono directo (personal) vs. protector/low-density (familia), acentos verde/azul, y modo DUA como opción de primera clase para lectura fácil.