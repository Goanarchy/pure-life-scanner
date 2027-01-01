# Auditoría de diseño — Pure Life Scanner

Fecha: 2027-01-01 · Alcance: UI móvil (Chrome Android / Pixel), PWA zero-cost.
Método: revisión de código + ejecución en dispositivo + verificación de reglas (typecheck, tests, build).

Leyenda: 🔴 malo · 🟡 mejorable · 🟢 corregido en esta ronda.

---

## 1. Lo estructural (causa raíz de "se ve roto")

| # | Hallazgo | Estado |
|---|---|---|
| 1.1 | **Ningún archivo importa el CSS.** `layout.tsx` no carga `globals.css` y `globals.css` no incluye Tailwind. Todas las clases `fixed`, `inset-0`, `flex`, `hidden`, `z-[90]` estaban muertas: la cámara no era full-screen, el overlay de escaneo no tapaba el menú, el sheet no era bottom-sheet y hasta los `<input type=file>` aparecían como botones nativos en la página. | 🟢 Convertidas las piezas estructurales (CameraView, ScanOverlay, Sheet, Modal, ErrorDialog, HistorySheet, wrapper, inputs) a **estilos inline**, que el dispositivo no puede ignorar. |
| 1.2 | Cientos de valores CSS sin unidad (`padding: "16 20"`), que el navegador descarta → proporciones apelmazadas. | 🟢 52 correcciones a `px`. |
| 1.3 | `backdrop-blur` / `color-mix` / hex-8 (prohibidos por requisito móvil). | 🟢 Eliminados. |
| 1.4 | Dos headers sticky apilados (global + resultado). | 🟢 El del resultado pasó a estático; el global se oculta durante cámara/escaneo. |

## 2. Visual

| # | Hallazgo | Estado |
|---|---|---|
| 2.1 | Sin sistema de sombras: todo plano. | 🟢 Elevación en 3 niveles + realce interior + degradados sutiles en tarjetas/botones. |
| 2.2 | Imagen de producto "bajada de internet sin fondo": recorte blanco flotando. | 🟢 `ProductImage`: tarjeta blanca con sombra y padding, skeleton shimmer, fallback con inicial, y elevación de resolución OFF (`.400`→`.800`). |
| 2.3 | Degradado purple/blue genérico en el hero. | 🟢 Paleta verde/botánico + cian/ámbar semánticos. |
| 2.4 | Rejillas de 3 y 2 columnas se estiraban en pantallas angostas ("cuadros estirados hacia abajo"). | 🟢 Utilidades responsivas (`.pls-steps`, `.pls-proscons`, `.pls-nutrient-cols`, `.pls-demo`) que apilan <430px. |
| 2.5 | Tipografía sin jerarquía clara. | 🟡 Pendiente: unificar escala (display 28-34, body 15, caption 12.5) y usar la fuente display del layout en títulos. |
| 2.6 | Splash de intro ausente (requisito). | 🟢 `IntroSplash` con ícono + nombre, se desvanece solo/al tocar/al abrir cámara. |

## 3. Mecánicas

| # | Hallazgo | Estado |
|---|---|---|
| 3.1 | `RadarTab` leía `g.news_and_alerts` (no existe; es `recent_news`) y trataba items como strings → **crasheaba** y mostraba `[object Object]`. | 🟢 Reescrito contra el esquema real. |
| 3.2 | Cuatro botones usaban `alert()` nativo. | 🟢 Sustituidos por sheets de detalle y modales de explicación. |
| 3.3 | Cámara: constraints fijos 1080p que fallan en algunos equipos; sin realce de enfoque; captura 0.92. | 🟢 Pide 1440p con fallback automático; focus continuo; JPEG 0.95; vibración; destello de obturador. |
| 3.4 | Guía de encuadre pequeña y estática. | 🟢 Más grande (92%), línea de escaneo animada, esquinas y glow. |
| 3.5 | Espera entre escaneo y resultado sin feedback claro; menú visible detrás generaba confusión. | 🟢 Overlay full-screen con miniatura de la foto + etapas; header oculto; transición suave a resultado. |
| 3.6 | Detección de código de barras solo cada 350ms sobre canvas. | 🟡 Pendiente: usar `requestVideoFrameCallback` y `BarcodeDetector` directo sobre el video para másfps. |

## 4. Funcionalidad / reconocimiento

| # | Hallazgo | Estado |
|---|---|---|
| 4.1 | "Nunca reconoce el producto": el barcode + OFF a veces no coinciden y el nombre queda vacío, sin explicar que igual se analiza. | 🟢 Mensaje explícito en el hero cuando la identidad es desconocida ("analizamos lo que se lee en la etiqueta"). |
| 4.2 | El pipeline sí analiza sin barcode (visión + búsqueda OFF por nombre/marca). Verificado: provider Gemini configurado. | 🟢 Confirmado. |
| 4.3 | Si la foto es borrosa, el resultado llega con "datos incompletos" pero sin guiar al usuario a repetir la foto. | 🟡 Pendiente: banner persistente + botón "repetir foto" cuando `is_provisional`. |

## 5. Utilidad y presentación de datos

| # | Hallazgo | Estado |
|---|---|---|
| 5.1 | Filas verticales largas (lista de ingredientes, radar) sin jerarquía. | 🟢 Lista de ingredientes colapsada a 6 con "Ver los N"; radar agrupado por sección con conteos. |
| 5.2 | Puntaje mostrado dos veces (badge gigante duplicado). | 🟢 Bloque compacto único con anillo y "ver cómo se calcula". |
| 5.3 | Explicaciones en lenguaje simple al tocar (requisito). | 🟢 Modales "¿Qué significa…?" + sheets por dato. |
| 5.4 | Datos crudos (IDs, versiones) visibles. | 🟢 Eliminado. |
| 5.5 | Nutrición: muchos nutrientes en lista plana. | 🟡 Pendiente: agrupar por semáforo (lo bueno / moderado / alto) en vez de lista. |

## 6. Reglas cumplidas (zero-cost y móvil)

- Tailwind v4 / Google Fonts / Lucide / Motion: todo free. 🟢
- Sin emojis como iconos. 🟢
- CSS seguro para Chrome Android (sin `color-mix`, sin `@layer` crítico, sin hex-8, sin `backdrop-blur`). 🟢
- Scoring determinista intacto: 199/199 tests, granola=100, soda=49. 🟢

## 7. Roadmap sugerido (por impacto)

1. **Cámara:** `requestVideoFrameCallback` + detector sobre video; auto-focus point en el centro; overlay de "acércate más" cuando el barcode está borroso.
2. **Resultado:** agrupar nutrientes por semáforo; sticky mini-score al hacer scroll; compartir resultado como imagen.
3. **Historial:** miniaturas + filtro por puntaje.
4. **Accesibilidad:** `prefers-reduced-motion` ya respetado en tokens; añadir foco visible consistente y labels A/B en tabs.
5. **Rendimiento:** precargar la vista de resultado (skeleton) para reducir la espera percibida.
