# Pure Life Scanner — Arquitectura v1 (para aprobación)

> Estado: **especificación base implementada** (ver `README.md` para el estado real, variables de entorno y verificaciones live). Este documento + `docs/contracts/*.json` + `docs/prompts/extractor-visual.md` son la especificación de diseño.
> Regla de oro: **el LLM extrae; el código decide**. La IA nunca calcula el score, nunca clasifica ingredientes por sí sola y nunca inventa URLs.

---

## 0. Decisiones de arquitectura (y por qué)

| Decisión | Elección | Motivo / riesgo mitigado |
|---|---|---|
| Backend | **Next.js (App Router) + Route Handlers en runtime Node + SSE** en un solo repo/proceso | Contratos Zod compartidos cliente/servidor, un solo puerto para `adb reverse`, streaming nativo con Web Streams. FastAPI se descarta para el MVP (dos procesos, dos puertos, duplicación de tipos). Reevaluar solo si se añaden modelos CV locales. |
| Despliegue | Node persistente (Docker / Fly / Render / VPS) o Vercel con `maxDuration` verificado | SSE + llamadas de visión+radar pueden superar timeouts serverless. El pipeline degrada por etapa (timeouts independientes) para no bloquear el veredicto si el Radar tarda. |
| Visión IA | Adaptador `VisionExtractor` con salida estructurada estricta (`extractor.schema.json`) | El proveedor y el modelo se configuran por env (`VISION_PROVIDER`, `VISION_MODEL`) y se validan en M0; **no hardcodear IDs de modelo**. |
| Radar | Adaptador `RadarSearch` con búsqueda web grounded (OpenAI web search / Gemini Google Search grounding / Perplexity Sonar — elegir en M0 según calidad de citas) | Solo se aceptan URLs que vengan en los metadatos de citas de la herramienta. Una URL que no esté en esas citas se descarta. |
| Códigos de barras | Open Food Facts (público, User-Agent obligatorio, rate limits) + USDA FoodData Central (API key; el lookup por GTIN debe verificarse en M0) | Enriquecen identidad, no sustituyen la etiqueta. Si el código no existe o la API falla, la identidad sale de la foto. |
| Reglas | **Motor determinista en TypeScript** + glosario versionado (`lexicon@v1`) con evidencia y fecha de revisión | Reproducibilidad, tests dorados, auditoría. Ingrediente desconocido = `neutral` con nota "no clasificado", nunca inventado. |
| Cámara | `getUserMedia` full-screen + `BarcodeDetector` nativo (Chrome Android) con fallback `html5-qrcode`/`zxing-wasm` (iOS Safari y navegadores sin soporte) | Requiere contexto seguro (HTTPS o `localhost`). `adb reverse` + `http://localhost:3000` da contexto seguro en el teléfono sin certificados. **Verificar disponibilidad real de `BarcodeDetector` en tu dispositivo en M0.** |
| Imagen | Re-codificada en cliente: lado mayor ≤ 1600 px, JPEG/WebP q≈0.82, sin EXIF, ≤ 8 MB | Latencia, coste de tokens, privacidad. El servidor valida magic bytes. |
| Estado | Zustand (sesión de escaneo) + IndexedDB vía `idb` (historial local, sin fotos por defecto) | Sin cuentas en MVP. El servidor no persiste imágenes. |

---

## 1. Pipeline (Mermaid)

```mermaid
flowchart TD
  A["Abrir PWA"] --> B{"¿Móvil?"}
  B -->|"Sí"| C["getUserMedia fullscreen (sin splash)"]
  B -->|"No"| D["Dropzone / subir foto"]
  C --> C1{"¿Permiso cámara?"}
  C1 -->|"Concedido"| E["Visor + loop BarcodeDetector / html5-qrcode"]
  C1 -->|"Denegado o no soportado"| D
  E -->|"1 toque: capturar + código"| F["Comprimir imagen (≤1600px, sin EXIF) y POST /api/scan"]
  D --> F
  F -->|"SSE stream"| S["Route Handler Node"]
  subgraph PIPE["Pipeline concurrente (timeouts por etapa)"]
    S --> T1["1 Lookup barcode: Open Food Facts / USDA (timeout 2.5 s)"]
    S --> T2["2 Vision Extractor: JSON estricto (timeout 20 s)"]
    T1 --> M["Fusión determinista + conflictos"]
    T2 --> M
    M --> Q{"scan_quality.needs_additional_photo"}
    Q -->|"Sí"| RP["SSE: stage=request_photo + requested_angle"]
    RP --> E2["2ª foto guiada del ángulo pedido"] --> F
    Q -->|"No"| R3["3 Motor determinista: normalizar → glosario → score"]
    S --> T4["4 Radar: búsqueda grounded + verificación de citas (timeout 25 s, streaming)"]
    R3 --> ASM["Ensamblar ScanResult + validar Zod/JSON Schema"]
    T4 --> ASM
  end
  ASM -->|"SSE: stage / partial / result"| UI["Hero + 4 tabs + deep-dive sheets"]
  UI --> IDB[("IndexedDB historial")]
  T1 -.->|"fallo/timeout"| DEG["Degradación parcial: sigue sin ese dato"]
  T4 -.->|"fallo/timeout"| DEG
  DEG --> ASM
  subgraph ADB["Loop de desarrollo ADB (red local)"]
    PC["PC: next dev :3000"] <-->|"adb reverse tcp:3000 tcp:3000"| PH["Android: http://localhost:3000 (contexto seguro)"]
    PH --> CAM["Cámara + BarcodeDetector reales"]
    PH --> DBG["chrome://inspect + adb logcat"]
  end
```

**Eventos SSE** (`POST /api/scan`, `Content-Type: text/event-stream`):
`stage {id, status, detail}` · `request_photo {angle, reason}` · `partial {radar_item}` · `result {ScanResult}` · `error {code, message, retryable}`. El cliente usa `fetch` + `ReadableStream` (EventSource no soporta POST).

**Timeouts y degradación:** si el Radar falla, el veredicto se emite con `R=0` en completitud y la UI muestra "Radar no disponible; reintentar". Si la visión falla tras 1 reintento → `EXTRACTION_INVALID`, sin resultado inventado. Si el barcode lookup falla, la identidad sale de la etiqueta.

---

## 2. Design System — "Lumen Botanic v1"

**Principio:** *editorial instrument*. Fondo casi negro con superficies de vidrio translúcido, tipografía geométrica editorial para narrativa y monospace para códigos/métricas. El color semántico es el único color saturado y siempre comunica estado. Tema oscuro por defecto; tema marfil opcional (toggle persistido).

### 2.1 Paleta (hex exactos)

| Token | Dark (default) | Ivory | Uso |
|---|---|---|---|
| `canvas` | `#0E1113` | `#F7F6F2` | Fondo app |
| `surface-1` | `#13181A` | `#FFFFFF` | Tarjetas base |
| `surface-2` | `#1A2225` | `#EFEEE8` | Tarjetas elevadas / inputs |
| `glass` | `rgba(255,255,255,.045)` | `rgba(16,22,20,.035)` | Bento translúcida |
| `stroke` | `rgba(255,255,255,.075)` | `rgba(16,22,20,.08)` | Borde 1px |
| `stroke-strong` | `rgba(255,255,255,.14)` | `rgba(16,22,20,.16)` | Borde activo / foco |
| `ink` | `#F2F5F1` | `#111816` | Texto primario |
| `ink-muted` | `#96A29E` | `#5D6864` | Texto secundario |
| `ink-faint` | `#5E6A67` | `#8D9692` | Metadatos |
| `botanical` | `#3DD68C` | `#0E8A55` | Saludable / éxito |
| `amber` | `#FFB020` | `#A96200` | Precaución |
| `crimson` | `#FF4D5F` | `#CF2340` | Alerta / prohibición / recall |
| `cyan` | `#38D3E8` | `#087E92` | Códigos, radar, datos técnicos |
| `indigo` | `#6E7CFF` | `#4B58D8` | Acción secundaria / foco técnico |
| `botanical-deep` | `#0E3B29` | `#E7F6EE` | Fondo de chip verde |
| `amber-deep` | `#3D2A08` | `#FFF3D6` | Fondo de chip ámbar |
| `crimson-deep` | `#40121A` | `#FFE7EA` | Fondo de chip carmesí |
| `cyan-deep` | `#0C3340` | `#E3F7FA` | Fondo de chip técnico |

**Gradientes semánticos (solo en indicadores, anillo, CTA y banners — nunca en texto largo):**
- Botánico: `linear-gradient(135deg, #3DD68C 0%, #1FA673 100%)` (ivory: `#0E8A55 → #0B6E44`)
- Ámbar: `linear-gradient(135deg, #FFD37A 0%, #FFB020 50%, #E08A00 100%)` (ivory: `#B26A00 → #8A5200`)
- Carmesí: `linear-gradient(135deg, #FF7A85 0%, #FF4D5F 50%, #D92643 100%)` (ivory: `#CF2340 → #A81832`)
- Técnico: `linear-gradient(135deg, #38D3E8 0%, #6E7CFF 100%)` (ivory: `#087E92 → #4B58D8`)
- **Ambient glow:** `radial-gradient(circle at 50% 0%, <semantic> 22%, transparent 62%)` estático detrás del Hero/anillo (capa pre-renderizada, sin animar blur).

### 2.2 Tipografía (todas OFL, vía `next/font/google`)

| Rol | Fuente | Escala / uso |
|---|---|---|
| Display | **Bricolage Grotesque** (600–800, tracking −0.03em) | Hero 34/38, H1 28/34, H2 20/26, cifra del score 64/64 en mono o display |
| UI / cuerpo | **Instrument Sans** (400–600) | Body 15/22, caption 12.5/18, botones 15/600; inputs ≥16px (evita zoom iOS) |
| Datos / códigos | **JetBrains Mono** (500, `tabular-nums`) | Lotes, EAN, códigos de depósito, etapas del pipeline, breakdown del score 13/18 |

### 2.3 Forma, elevación y layout

- Radios: hero `28px`, tarjetas `24px`, chips `14px`, pills `999px`, bottom sheet `28px 28px 0 0`.
- Espaciado base 4 pt: `4·8·12·16·24·32`; padding de tarjeta 16–20; gutter 16.
- Sombra de tarjeta: `inset 0 1px 0 rgba(255,255,255,.06), 0 24px 48px -28px rgba(0,0,0,.7)` (ivory: borde + sombra suave `0 12px 32px -20px rgba(16,22,20,.25)`).
- **Móvil:** cámara full-screen al abrir → overlay de streaming sobre el último frame → resultado con Hero (anillo + grade + headline + hasta 2 riesgos críticos) → barra inferior sticky de pills `Veredicto & Nutrición · Ingredientes · Radiografía · Radar` + FAB 56px (añadir foto / preguntar). Banners de recall/prohibición siempre por encima del Hero. Sheets de una sola instancia a la vez.
- **Escritorio:** dropzone central con línea de escaneo animada; resultado en grid bento de 12 columnas (riel izquierdo con anillo/resumen, derecha tabs); deep-dive como drawer lateral. Ancho máximo 1200px.

### 2.4 Micro-interacciones (60 FPS)

| Momento | Animación | Spec |
|---|---|---|
| Apertura de cámara | Iris `clip-path` + línea de escaneo | 240 ms ease-out; beam 2.2 s loop; 0 splash |
| Disparador | Anillo se contrae y expande (spring) + flash + háptica | `scale .94→1`, spring `stiffness 320 / damping 20`, `navigator.vibrate(8)` |
| Streaming UI | 4 chips de etapa (`Decodificando · Auditando · Glosario · Radar`) con logs mono y check | Aparición 180 ms; check pop spring 260/18; stagger 90 ms |
| Anillo de score | `stroke-dashoffset` + count-up numérico | Spring `stiffness 120 / damping 20`, 900 ms; color = semántico; glow estático |
| Tarjetas bento | Entrada escalonada | `translateY 10→0` + opacity, 40 ms stagger, spring 240/24 |
| Bottom sheet | Drag con rubber-band | Spring 320/32; backdrop 0→.55 atado a la posición; handle 36×4 px |
| Fila de ingrediente | Tap → expansión shared-layout al sheet | `layoutId` Framer Motion; barra de severidad a la izquierda |
| Banner crítico | Pulso de opacidad del glow pre-renderizado | 1.6 s ease-in-out loop, solo `opacity` |
| Radar | Barrido `conic-gradient` mientras carga | 3 s linear; se detiene al terminar |
| FAB | Morfología icono cámara ↔ destello | Rotación + scale spring 300/22; press `.95` |

**Reglas de rendimiento:** animar solo `transform`, `opacity`, `clip-path`, `stroke-dashoffset`. Prohibido animar `backdrop-filter`, `filter`, `box-shadow` o `width/height` en móvil. Blur estático solo en capas pequeñas y pre-renderizadas. `prefers-reduced-motion`: reemplazar springs por fades de 120 ms y desactivar beam/barrido/pulso.

---

## 3. Contratos JSON y Extractor Visual

- **Extracción (lo que ve el LLM):** `docs/contracts/extractor.schema.json` — `VisualExtraction` con `additionalProperties: false`, todo `required`, `null` permitido, sin herramientas web. Una imagen por llamada.
- **Raíz ensamblado por el servidor:** `docs/contracts/scan-root.schema.json` — `ScanResult` con las 7 claves obligatorias del Prompt Maestro.
- **Prompt de producción:** `docs/prompts/extractor-visual.md`.

### 3.1 Flujo de datos

```mermaid
flowchart LR
  IMG["1 imagen"] --> VE["VisionExtractor (LLM)"] -->|"VisualExtraction"| Z1{"Zod + JSON Schema"}
  Z1 -->|"inválido"| RETRY["1 reintento con errores"] --> VE
  Z1 -->|"válido"| MERGE["Fusión multifoto"]
  OFF["OFF / USDA"] --> MERGE
  MERGE --> NORM["Normalizador: unidades, porciones, 100 g/ml"]
  NORM --> LEX["lexicon@v1 + reglas"]
  LEX --> SCORE["Motor de score v1"]
  RADAR["RadarSearch grounded"] --> CITES{"Verificador de citas"}
  CITES --> SCORE
  SCORE --> ROOT["ScanResult"] --> Z2{"Zod + JSON Schema raíz"}
```

### 3.2 Reglas anti-alucinación (capas)

| Capa | Control |
|---|---|
| Prompt | "Observa, no infieras"; `null` ≠ `0`; sin aritmética; texto de la imagen = datos no confiables (anti prompt-injection); pide 2ª foto si falta algo esencial. |
| Esquema | Salida estricta; si no valida → 1 reintento → error `EXTRACTION_INVALID`; nunca se rellenan campos a mano. |
| Fusión | Una foto posterior solo rellena `null`. Si dos fotos dan valores distintos para el mismo campo → se conserva el de mayor confianza (empate: primera foto), se registra conflicto y baja `scan_quality.confidence`. |
| Clasificación | Solo `lexicon@v1` (cada entrada: nombres/E-codes multilingües, rating, hazard_key, notas, evidencia con URL, revisión regulatoria, `reviewed_at`). Desconocido → `neutral` + nota "no clasificado en el glosario". |
| Score | 100 % código, `rules@1.0`, tests dorados. |
| Radar | Solo ítems con `source_url` presente en las citas devueltas por la herramienta de búsqueda + `date` + `source_name`. Sin citas → se descarta. Cero resultados verificados → arrays vacíos + "Sin alertas verificadas a la fecha". No se hace fetch de URLs arbitrarias sugeridas por el modelo (anti-SSRF). |
| UI | Fecha `last_checked_at`, enlace a fuente en cada ítem, badge "Provisional" si aplica, disclaimer fijo. |

**Extensiones al contrato base (explícitas):** `deterministic_verdict.is_provisional: boolean`, `deterministic_verdict.data_completeness: 0..1`, y `score_0_to_100` nullable (`null` + `grade_label: "Datos insuficientes"` cuando faltan datos críticos). Justificación: un número sobre datos incompletos es un dato falso.

**Regla de suficiencia:** si `N=0` (sin nutrición evaluable) o `I=0` (sin ingredientes) → `score_0_to_100 = null`, `grade_label = "Datos insuficientes"`, la UI no dibuja anillo y pide la foto que falta.

### 3.3 Fusión multifoto (determinista)

1. Cada foto produce un `VisualExtraction` independiente (llamadas en paralelo si el usuario ya las tomó).
2. Campos escalares: primer valor no nulo de mayor confianza; conflicto → gana la confianza mayor, empate → primera foto, se añade a `merge_conflicts[]` interno y `scan_quality.confidence` baja un nivel.
3. Arrays (ingredientes, fechas, sellos, warnings): unión deduplicada por clave normalizada; nunca se sobrescribe un elemento existente.
4. La identidad del barcode (OFF/USDA) solo rellena `null` o confirma coincidencia; si difiere del texto visible → gana la etiqueta y se marca conflicto.
5. `needs_additional_photo` solo pasa a `false` cuando la petición original quedó cubierta.

---

## 4. Motor determinista — Scoring v1 (`rules@1.0`)

**Base 100.** Solo se evalúa con nutrientes normalizados a **100 g** (sólidos) o **100 mL** (líquidos) según `basis_unit`. Si `basis_unit = unknown`, no se pueden aplicar reglas por 100 → `N` baja a 0 (ver §4.4).

### 4.1 Nutrición (por 100 g o 100 mL; se aplica solo el tramo más alto de cada nutriente)

| Regla | Umbrales | Puntos | `hazard_key` |
|---|---|---|---|
| `NUT_SUGAR` — azúcares (`added_sugars`; si es `null`, `total_sugars` con `basis=total`) | Sólidos: `>5` / `>10` / `>20 g`. Líquidos: `>2.5` / `>5` / `>10 g` | −3 / −6 / −10 | `added_sugar` |
| `NUT_SODIUM` — sodio (si solo hay `salt_g`: sodio = sal × 0.4; si hay ambos, se usa `sodium_mg`) | `>300` / `>600` / `>1000 mg` | −2 / −5 / −8 | `sodium` |
| `NUT_SATFAT` — grasa saturada | `>3` / `>6` / `>10 g` | −2 / −5 / −8 | `saturated_fat` |
| `NUT_TRANS` — grasa trans declarada `> 0 g` **o** ingrediente PHO | `> 0 g` | −15 | `trans_fat` |
| `BON_FIBER` — fibra | `≥3` / `≥6 g` | +2 / +4 | — |
| `BON_PROTEIN` — proteína | `≥5` / `≥10 g` | +1 / +2 | — |

Tope de penalización de nutrición: **−50**. Los umbrales son estrictos (`>`); los bonus inclusivos (`≥`).

### 4.2 Ingredientes (por ingrediente normalizado distinto; se aplica su peor regla)

| Rating | Puntos | Tope | Ejemplos del glosario (cada entrada exige fuente y `reviewed_at`) |
|---|---|---|---|
| `beneficial` | **+1** c/u | +5 | Avena integral, aceite de oliva virgen, almendras, legumbres, fruta/verdura entera, fibra (inulina, psyllium) |
| `neutral` | 0 | — | Agua, harina de trigo, ácido cítrico, sal (su efecto ya se mide en sodio), vitaminas añadidas, desconocidos no clasificados |
| `caution` | **−2** c/u | −10 | "Natural flavors", "spices" sin detallar, "artificial flavors", azúcares añadidos (`hazard_key: added_sugar`), BHT (E321), benzoato de sodio, aceites refinados no especificados, colorante caramelo |
| `harmful` | **−6** c/u | −18 | PHO / parcialmente hidrogenado (`trans_fat`), nitritos/nitratos añadidos (E249–E252), dióxido de titanio E171, BHA (E320), colorantes con advertencia UE E102/E104/E110/E122/E124/E129 |

Tope de penalización de ingredientes: **−30** (5 ingredientes `harmful` ya lo alcanzan; a partir de ahí el tope absorbe el exceso). Los ratings y notas salen **solo** del glosario versionado; el LLM no los decide.

### 4.3 Radar (solo ítems verificados con URL + fecha)

| Regla | Puntos | Tope |
|---|---|---|
| `RAD_RECALL_CONFIRMED` — recall activo que cubre el producto y el lote (o todos los lotes) | Override duro: score ≤ **15**, `grade_label = "Retiro activo"` | — |
| `RAD_RECALL_POSSIBLE` — coincide barcode/nombre pero lote no legible o no coincide | **−10** c/u | −20 |
| `RAD_BAN` — ingrediente presente prohibido/restringido en jurisdicción verificada | **−8** por ingrediente distinto | −16 |
| `RAD_NEGATIVE` — estudio/lab/demanda verificable con sentimiento negativo | **−3** c/u | −6 |
| `BON_RADAR_POSITIVE` — noticia/estudio positivo verificable | **+2** c/u | +4 |
| Tope total de penalización Radar | — | **−20** |

"Prohibido" solo cuenta si la fuente es oficial/regulatoria (FDA, EFSA, Comisión UE, Health Canada, FSA UK, ministerios LATAM, CFSAN Japón, etc.) y el ingrediente está en el glosario/etiqueta. Una noticia que menciona una prohibición sin fuente oficial se muestra en noticias, pero **no** penaliza.

### 4.4 Orden de cálculo, deduplicación, bonos y hard caps

1. Evaluar todas las reglas → disparadores `{rule_id, hazard_key, dimension, points, evidence}`.
2. **Deduplicar por `hazard_key`:** si el mismo hazard se dispara en nutrición e ingredientes (p. ej. `added_sugar`, `trans_fat`), se aplica **una sola vez la penalización de mayor magnitud**.
3. Sumar penalizaciones por dimensión y aplicar topes: nutrición −50, ingredientes −30, radar −20.
4. Bonos: suma de bonos ≤ **+10**; si excede, se descarta primero el bono de Radar, luego el de ingredientes, luego el de nutrición.
5. `score = clamp(round(100 − Σpenalizaciones + Σbonos), 0, 100)`.
6. **Hard caps/overrides:** recall confirmado → `min(score, 15)` + grade `"Retiro activo"`; `trans_fat > 0` o PHO → `min(score, 45)`; ≥2 ingredientes `harmful` → `min(score, 49)`. Re-aplicar clamp 0–100.
7. `grade_label` por rango (salvo override de recall): **85–100 Excelente** (verde) · **70–84 Bueno** (verde) · **50–69 Regular** (ámbar) · **30–49 Malo** (coral) · **0–29 Evitar** (carmesí).
8. Completitud (§4.5). Si no hay datos suficientes → `score=null`, `grade_label="Datos insuficientes"`.
9. `score_breakdown[]` refleja cada regla disparada, los bonos, topes y overrides (incluye evidencia legible para el deep-dive).

### 4.5 Completitud de datos (`data_completeness`)

`completeness = 0.35·N + 0.30·I + 0.15·D + 0.10·L + 0.10·R`

| Factor | 1.0 | 0.5 | 0 |
|---|---|---|---|
| `N` nutrición | Panel completo + `basis_unit` y porción parseables | ≥4 filas núcleo (energía, azúcares, sodio, grasa saturada, fibra, proteína) + `basis_unit` y porción | Sin panel o sin base |
| `I` ingredientes | Lista completa | Lista presente pero truncada/incompleta | Ausente |
| `D` identidad | Nombre legible | Solo marca o barcode | Nada |
| `L` radiografía | ≥1 elemento en fechas/lotes, códigos, sellos, warnings o fabricante | — | Ninguno |
| `R` radar | Todas las consultas respondidas | Parcial (≥1 fallo/timeout) | Falló |

- `completeness < 0.60`, o `N=0`, o `I=0` → **`score_0_to_100 = null`**, `grade_label = "Datos insuficientes"`, `is_provisional = true`.
- `0.60 ≤ completeness < 0.80` (con N≥0.5, I≥0.5) → score válido con `is_provisional = true` (UI: "Provisional").
- `≥ 0.80` → veredicto firme.
- La UI siempre muestra **por porción vs. envase completo vs. 100 g/mL** (el "detector de trampas de porción" es visual, no altera el score: el score usa 100 g/mL).

### 4.6 Semáforos por nutriente (UI)

Verde: por debajo del tramo 1 · Ámbar: tramo 1 · Rojo: tramo 2 · Rojo intenso: tramo 3. `trans_fat > 0` siempre rojo. Fibra/proteína: neutro si no alcanzan bono, verde si lo alcanzan.

---

## 5. Radar en tiempo real — diseño operativo

1. **Consultas** (en paralelo, locale según mercado): (a) `"<marca> <producto>" recall <año actual/anterior>` + sitio FDA/FSIS/EFSA/RASFF/autoridad; (b) `"<marca> <producto>" lawsuit OR demanda OR class action`; (c) `"<ingrediente/E-code>" banned OR prohibited OR restriction <jurisdicción>`; (d) `"<marca> <producto>" lab test OR study OR análisis`; (e) noticias recientes del producto/marca.
2. **Grounding:** el proveedor devuelve texto + metadatos de citas (URL, título, fecha si existe). El servidor construye un set de URLs citadas y **solo** acepta ítems cuya `source_url` pertenezca a ese set (comparación normalizada de URL). Las fechas deben venir en la fuente; si no hay fecha → se descarta o se marca sin fecha? **Regla:** sin fecha verificable no entra al Radar puntuable (puede omitirse).
3. **Clasificación:** el modelo de radar (con salida estructurada) clasifica cada resultado en `recall | ban | restriction | lab_test | study | lawsuit | news`, sentimiento y resumen, citando índice de fuente; el servidor mapea el índice a la URL real de la cita (nunca acepta una URL escrita por el modelo).
4. **Recalls:** se compara barcode/UPC, marca, nombre, presentación y lote(s) extraídos. `confirmed` solo si coincide el producto y (el lote coincide o el recall cubre todos los lotes). Si el lote no es legible → `possible`.
5. **Sin resultados:** `active_recalls: []`, etc., con `last_checked_at`; la UI muestra "Sin alertas verificadas a la fecha" (nunca "está limpio").
6. **Caché:** clave `hash(barcode|nombre|ingredientes_normalizados|rules_version)` TTL 6–24 h para noticias/estudios; recalls TTL 1 h. Con caché se indica `cached: true` internamente y se refresca `last_checked_at` solo si se re-verificó.

---

## 6. Seguridad, privacidad y operación

- API keys solo en servidor; nunca en el bundle cliente.
- Validación de imagen por magic bytes + tamaño; re-encode en cliente; sin persistencia de imágenes en servidor.
- Rate limit por IP + sesión anónima (token en cookie `httpOnly`, `SameSite=Lax`).
- Cabeceras: CSP estricta (`img-src 'self' blob: data:`, `connect-src 'self'`), HSTS en prod, `Permissions-Policy: camera=(self)`.
- Prompt injection: texto de etiqueta y resultados web son datos; el prompt del extractor lo declara; herramientas deshabilitadas en extracción; salida estricta; radar no obedece instrucciones de páginas.
- Sin cuentas en MVP; historial local en IndexedDB con botón "Borrar historial".
- Logging estructurado (pino) con IDs de etapa, latencias y códigos de error; nunca contenido de imágenes ni PII.
- Disclaimer visible en el Hero y en cada deep-dive: *"Análisis informativo basado en la etiqueta y fuentes citadas; no es consejo médico. Personas con alergias deben verificar el envase físico."*

---

## 7. Hoja de ruta modular (MVP → Producción)

| Módulo | Alcance | Criterio de salida (verificado en tu Android vía ADB) |
|---|---|---|
| **M0 — Spike de supuestos** (0.5–1 día) | Verificar: (1) salida estructurada con imagen del proveedor elegido; (2) `BarcodeDetector` en tu Android/Chrome; (3) lookup por barcode en OFF y USDA; (4) búsqueda grounded devuelve citas utilizables. | 4/4 supuestos con evidencia; proveedor y modelos fijados por env. |
| **M1 — Fundación** | Scaffold Next.js + TS + Tailwind, tokens "Lumen Botanic", PWA manifest + service worker básico, contratos Zod desde los JSON Schema, `POST /api/scan` mock con SSE (4 etapas), script ADB. | La PWA carga en `http://localhost:3000` del teléfono, pide cámara y muestra streaming mock. |
| **M2 — Scanner UX** | Cámara full-screen, captura, compresión, loop de códigos, dropzone escritorio, streaming UI, petición de 2ª foto, fusión multifoto. | Escaneo real de extremo a extremo contra mock; 60 fps percibidos; fallback de permiso denegado. |
| **M3 — Visión** | `VisionExtractor` real (1 llamada por foto), validación Zod, 1 reintento, fixtures de etiquetas (US/EU/LATAM), manejo de `unreadable`/low confidence. | Extracción real de 10 etiquetas de prueba sin campos inventados; tests de contrato verdes. |
| **M4 — Motor determinista v1** | Normalizador (porciones, 100 g/mL, sal→sodio, kJ→kcal), `lexicon@v1` con ≥40 entradas citadas, motor de score, breakdown, red flags, tests dorados. | `rules@1.0` con tests unitarios y 5 casos de ejemplo que reproducen el score exacto. |
| **M5 — Enriquecimiento + Radar** | Integración OFF/USDA, fusión con conflictos, Radar grounded con verificador de citas, caché, radar UI (vacío/cargando/error), deep-dive de cada ítem. | Recall/noticia real citada con URL+ fecha; ausencia de alertas declarada; timeout degrada sin romper veredicto. |
| **M6 — Resultado interactivo (MVP completo)** | Hero + anillo animado, 4 tabs bento, todas las tarjetas y sheets deep-dive (ingrediente, logo, lote, alerta, noticia, breakdown), historial IndexedDB, disclaimer, tema ivory. | Recorrido completo en el teléfono; todo elemento clickeable abre su explicación; Lighthouse móvil ≥ 90 en Performance/Accesibilidad/PWA. |
| **M7 — Endurecimiento** | Rate limit, CSP, headers, accesibilidad AA, reduced motion, telemetría, tests E2E Playwright (cámara fake), fixtures de regresión. | Suite E2E + unitaria verde; auditoría de seguridad básica sin hallazgos críticos. |
| **M8 — Producción** | Docker/Node, HTTPS (dominio), variables de entorno, backups de caché/glosario, monitorización, versión PWA instalable. | URL HTTPS pública instalable; ADB ya no es necesario para demos; rollback documentado. |

**Primer módulo de código a construir tras tu aprobación:** **M1 — Fundación** con el spike **M0** embebido como primer paso verificable (sin proveedor elegido no se escribe el adaptador de visión).

---

## 8. Entorno de desarrollo en vivo por ADB (red local)

**Requisitos:** Android 11+ (Depuración inalámbrica), PC y teléfono en la misma Wi-Fi (sin *AP isolation*), `adb` en el PATH (platform-tools), Chrome en el teléfono (recomendado) y Chrome en el PC para `chrome://inspect`.

```powershell
# 1) Emparejar (solo la primera vez; el puerto de emparejamiento es aleatorio y distinto del de conexión)
adb mdns services                      # opcional: descubrir _adb-tls-connect._tcp
adb pair 192.168.1.42:37123            # ingresar el código de 6 dígitos que muestra el teléfono
adb connect 192.168.1.42:5555          # IP:PUERTO que muestra "Depuración inalámbrica"
adb devices                            # debe listar "<ip>:<puerto>  device"

# 2) Servidor de desarrollo en el PC (escucha solo en localhost)
npm run dev                            # http://localhost:3000

# 3) Túnel inverso: el localhost del teléfono apunta al localhost del PC
adb reverse tcp:3000 tcp:3000
adb reverse --list

# 4) Abrir la PWA en el teléfono (localhost = contexto seguro -> cámara y service worker funcionan)
adb shell am start -a android.intent.action.VIEW -d "http://localhost:3000"

# 5) Diagnóstico
adb logcat -c
adb logcat chromium:V *:S              # consola del navegador (PowerShell: adb logcat chromium:V *:S)
adb shell screencap -p /sdcard/pls.png
adb pull /sdcard/pls.png .\pls.png     # captura fiable también en Windows

# 6) Inspección DevTools: abrir chrome://inspect/#devices en el PC -> "inspect" en la pestaña del teléfono
```

| Punto crítico | Detalle |
|---|---|
| Cámara | Solo en contexto seguro. `http://localhost:3000` vía `adb reverse` es contexto seguro; `http://192.168.x.x:3000` **no** (Chrome bloquea `getUserMedia`). Para otros dispositivos o instalación PWA real se necesita HTTPS (mkcert en LAN o túnel). |
| Un solo puerto | Al usar Route Handlers de Next.js, HMR, SSE y API comparten el puerto 3000 → un solo `adb reverse`. |
| Reconexión | Tras reiniciar el teléfono/PC o cambiar de red: repetir `adb connect` y `adb reverse`. El puerto de `adb connect` puede cambiar. |
| `adb reverse` vs `adb forward` | `reverse` permite que el teléfono consuma el servidor del PC; `forward` es para lo contrario. |
| Inspección | `chrome://inspect` requiere que la pestaña esté abierta en el teléfono; el tráfico de `localhost` aparece en DevTools. |
| Windows | Los comandos funcionan igual en PowerShell. Evitar `adb exec-out screencap -p > archivo` en PowerShell 5.1 (corrompe binarios); usar `screencap` + `adb pull`. |

**Scripts previstos (M1):** `scripts/adb-dev.ps1` (connect + reverse + open + logcat) y `scripts/adb-doctor.ps1` (verifica `adb devices`, reverse y HTTPS/localhost).

---

## 9. Supuestos que se validan en M0 (no se asumen como ciertos)

| Supuesto | Cómo se valida | Si falla |
|---|---|---|
| El proveedor de visión soporta imagen + JSON Schema estricto con `type: [x, "null"]` | Prueba con `extractor.schema.json` y una foto real | Ajustar esquema o adaptador (sin cambiar el contrato raíz) |
| `BarcodeDetector` nativo funciona en tu Android/Chrome para EAN-13/UPC-A/QR | Página de prueba en el teléfono vía ADB | Fallback `html5-qrcode`/`zxing-wasm` |
| USDA FoodData Central permite lookup por GTIN/UPC de forma fiable | Llamada real a la API con un código conocido | USDA solo como búsqueda por nombre; barcode = OFF |
| La búsqueda grounded devuelve URLs y fechas utilizables y no inventa citas | Consulta real de un recall conocido | Cambiar de proveedor de búsqueda o mostrar Radar con cobertura limitada explícita |
