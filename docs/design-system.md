# Pure Life Scanner — Sistema Visual v1

PWA móvil (Chrome Android, 384–430px). Principio: **papel cálido + tinta verde oscura + un solo acento botánico**. Nada de blanco clínico, nada de azul/morado, cero emojis.

---

## 1. Paleta

| Token | Hex | Rol | Contraste aprox. sobre fondo |
|---|---|---|---|
| `--bg` | `#F6F4EC` | Fondo general (papel cálido) | — |
| `--surface` | `#FFFFFF` | Tarjetas, bottom sheets | 1.2:1 (solo relieve, no texto) |
| `--ink` | `#16211B` | Títulos, texto principal (verde-negro) | ~14.9:1 ✔ |
| `--ink-2` | `#5A665C` | Texto secundario (verde-gris) | ~5.0:1 ✔ |
| `--leaf` | `#1F6B4A` | **Acento signature** (verde hoja profundo) | ~5.1:1 ✔ |
| `--good` | `#3E8E5A` | Semántico: puntaje alto / seguro | ~3.7:1 (solo ≥24px o iconos) |
| `--warn` | `#B97A1C` | Semántico: intermedio / cuidado | ~3.6:1 (solo ≥24px o iconos) |
| `--bad` | `#B4442E` | Semántico: bajo / evitar (terracota) | ~4.6:1 ✔ |

Reglas de uso:
- Puntaje 0–100: `--good` 70–100, `--warn` 40–69, `--bad` 0–39. El color NUNCA es el único canal: siempre número + palabra (Limpio / Razonable / Evitar).
- `--leaf` solo para: CTA, anillo de progreso, enlace activo, highlights. Nunca más de 2 elementos `--leaf` visibles por pantalla.
- Texto pequeño de acento sobre fondo: usar `--leaf` (pasa 4.5:1), no `--good`/`--warn`.

**Por qué no es genérica:** el fondo no es blanco puro ni gris frío (es papel cálido `#F6F4EC`); la tinta tiene matiz verde (no negro neutro); el acento es un verde hoja profundo, no el azul `#4F46E5`/morado de template; el semántico negativo es terracota orgánica, no el rojo error `#E53935`. La familia completa respira "herbario premium", no "app de clínica".

---

## 2. Elevación / relieve

Todo relieve = hairline + highlight interior + sombra ambiental. Sin `backdrop-filter`.

```css
/* E0 — plano (fondo) */           /* sin sombra */

/* E1 — superficie elevada (input, chip) */
box-shadow:
  inset 0 1px 0 rgba(255,255,255,0.70),
  0 1px 2px rgba(22,33,27,0.06),
  0 0 0 1px rgba(22,33,27,0.04);

/* E2 — tarjeta estándar */
box-shadow:
  inset 0 1px 0 rgba(255,255,255,0.85),
  0 2px 4px rgba(22,33,27,0.05),
  0 8px 16px -6px rgba(22,33,27,0.10);

/* E3 — sheet / CTA flotante / score card */
box-shadow:
  inset 0 1px 0 rgba(255,255,255,0.90),
  0 4px 8px rgba(22,33,27,0.06),
  0 16px 32px -12px rgba(22,33,27,0.18);
```

- **E0**: fondo y secciones de página.
- **E1**: campos de input, chips, botones secundarios.
- **E2**: cualquier tarjeta de contenido (ingredientes, nutrición).
- **E3**: bottom sheet del veredicto, FAB de escaneo, la tarjeta del score.

El highlight interior (`inset 0 1px 0 rgba(255,255,255,…)`) es lo que quita el look "material genérico": simula luz venida de arriba sobre papel.

---

## 3. Radios

| Token | px | Uso |
|---|---|---|
| `--r-sm` | 8 | chips, tags de ingrediente |
| `--r-md` | 14 | inputs, botones secundarios |
| `--r-lg` | 20 | tarjetas de contenido |
| `--r-xl` | 28 | tarjeta del score, sheet |
| `--r-pill` | 999 | CTA principal, filtros, badge de puntaje |

Anidamiento: radio interno = radio externo − 16 (mín. 0).

---

## 4. Tipografía

Display: **Space Grotesk** (`--font-display`) · Body: **Plus Jakarta Sans** (`--font-body`) · Mono: **JetBrains Mono** (`--font-mono`).

| Rol | Fuente | Tamaño/peso | Letter-spacing | Line-height |
|---|---|---|---|---|
| `display-xl` (el número 0–100) | Space Grotesk 700 | 56px | −0.03em | 1.0 |
| `h1` | Space Grotesk 600 | 26px | −0.02em | 1.2 |
| `h2` (título de tarjeta) | Space Grotesk 600 | 17px | −0.01em | 1.3 |
| `body` | Plus Jakarta Sans 400 | 15px | 0 | 1.5 |
| `body-strong` | Plus Jakarta Sans 600 | 15px | 0 | 1.4 |
| `caption` | Plus Jakarta Sans 500 | 12px | +0.04em (si es UPPERCASE) | 1.4 |
| `mono` (datos nutrición) | JetBrains Mono 500 | 13px | 0 | 1.4 |

Reglas:
- Números (puntaje, gramos, calorías) SIEMPRE en mono o display, nunca en body.
- Caption en UPPERCASE solo como eyebrow de tarjeta ("INGREDIENTES", "NUTRICIÓN"), 12px, `--ink-2`.
- Máximo 3 tamaños por pantalla visible.

---

## 5. Espaciado

Base **4pt**. Tokens: 4 · 8 · 12 · 16 · 24 · 32.

- Gutter de pantalla: **16px** (contenido a `calc((100% − 32px)/...)`, simples: padding 0 16px).
- Padding de tarjeta: **16px** (estándar) · **20px** (score card) · **12px 16px** (filas densas).
- Separación entre tarjetas: **12px**. Entre sección y tarjeta: **24px**.
- Entre eyebrow y título de tarjeta: 4px. Título al contenido: 12px.
- Táctil mínimo: 44px de alto en botones; gap entre targets ≥ 8px.

---

## 6. Patrones premium

1. **Halo radial del score.** Detrás del número 0–100: `<div>` de 180px con
   `background: radial-gradient(circle, rgba(62,142,90,0.16) 0%, rgba(62,142,90,0) 68%);`
   el color del halo cambia según banda (good/warn/bad con alpha 0.16). El número va encima en `display-xl`. Da profundidad sin imagens ni blur.

2. **Hairline degradado.** Divisor entre secciones:
   `height:1px; background:linear-gradient(90deg, rgba(22,33,27,0) 0%, rgba(22,33,27,0.14) 30%, rgba(22,33,27,0.14) 70%, rgba(22,33,27,0) 100%);`
   Nunca `<hr>` sólido: los degradados a transparente se sienten editados, no plantillados.

3. **Tarjeta con notch (pestana).** Título de tarjeta como etiqueta que "asoma":
   `.card-notch { position:relative; margin-top:14px; }` con un `<span>` posicionado en `top:-10px; left:16px; background:var(--bg); padding:2px 8px;` (caption UPPERCASE). Rompe la rectangularidad sin SVG ni clip-path.

4. **Anillo de progreso del puntaje.** SVG `circle` r=52, `stroke-width:8`, `fill:none`; pista `stroke:#E4E0D2` (papel oscuro), progreso con `stroke-linecap:round`, `transform:rotate(-90deg)`, animar `stroke-dashoffset` 600ms `cubic-bezier(0.22,1,0.36,1)` al montar el veredicto.

5. **Micro-springs y entrada escalonada.** Todos los motion con `cubic-bezier(0.22,1,0.36,1)` (ease-out con llegada), 240–400ms. Entrada del veredicto: score primero (fade+scale 0.96→1), luego ingredientes y nutrición con `animation-delay: 60ms / 120ms`, `translateY(8px)→0`. Nunca más de 3 elementos animándose a la vez.

---

## 7. Mecánicas ágiles de supermercado

**Flujo mínimo: 3 taps reales.**
1. **Tap 1 — abrir:** app arranca DIRECTAMENTE en cámara (permission screen es el "paso 0"). Sin splash, sin onboarding repetido, sin home vacía. Un solo botón FAB pill `--leaf`, 64px, con label "Escanear etiqueta".
2. **Tap 2 — escanear:** captura automática al detectar bordes (sin botón de disparo). Retroceso háptico/visual de "capturado". Si falla: overlay con "Acércate más a la etiqueta" + botón "Foto manual" (nunca dead-end).
3. **Tap 3 — veredicto:** en <800ms mostrar: anillo + número 0–100 + palabra (Limpio/Razonable/Eviar) en el viewport completo. Nada más.

**Qué mostrar primero (orden del veredicto):** score → veredicto en 1 palabra → top 3 "por qué" (1 positivo, 1 neutro, 1 negativo si existe) → resto plegable.

**Qué ocultar:** ingredientes completos (colapsados en "Ver 24 ingredientes"), tabla nutricional completa (solo calorías + azúcares + sodio destacados, resto en "Ver más"), historial (máx. 3 items recientes en home), radar (accesible solo desde "Detalles"). En supermercado se decide en 5 segundos: el veredicto manda, los datos son respaldo.

**Modo una mano:** todo el contenido crítico en el tercio inferior; FAB en bottom-right; sheet del veredicto con handle de arrastre.

---

## 8. Anti-genérico: checklist

| Hace que se vea genérico | Evitación en este proyecto |
|---|---|
| Fondo `#FFFFFF` puro o `#F5F5F5` frío | Fondo papel `#F6F4EC` + superficies blancas solo en tarjetas |
| Degradados azul→morado (`#667EEA`→`#764BA2`) | Prohibido; gradiente único permitido: halo radial del acento |
| Emojis como iconos | Iconografía de trazo 1.5px propio, color `--ink-2`/`--leaf` |
| Sombras azuladas/moradas | Todas las sombras con alpha de `--ink` (22,33,27) |
| Todo centrado, misma tarjeta una y otra vez | Score centrado, secciones con notch y hairlines asimétricas |
| Fuentes genéricas (system, Roboto, Inter) | Space Grotesk display + Plus Jakarta body + JetBrains para números |
| Rojo error `#E53935` / verde WhatsApp `#25D366` | Terracota `#B4442E` y hoja `#3E8E5A` |
| Bordes redondeados random (8, 12, 16, 20 mezclado) | Solo escala §3: 8/14/20/28/pill |
| Texto plano sin jerarquía | Números en display/mono, eyebrows UPPERCASE 12px, máx. 3 tamaños/pantalla |
| Animaciones lineales de 1s+ | Springs `cubic-bezier(0.22,1,0.36,1)` 240–400ms, escalonadas 60ms |
| Botón "Continuar" en cada paso | Captura automática + veredicto inmediato; cero fricción innecesaria |

---

*Nota técnica: todos los valores usan hex 6 dígitos y `rgba()`, compatibles con Chrome Android sin `color-mix()`, `oklch()` ni `backdrop-filter`.*