"use client";

/**
 * LeafScene3D
 * ------------------------------------------------------------------
 * Escena 3D premium, ligera y mobile-first para "Pure Life Scanner".
 * Ciclo animado en loop (~7.2 s) con cuatro fases:
 *   1. ESCANEO   — una lámina de luz verde barre verticalmente un
 *                  paquete low-poly sobre una losa, con un glow
 *                  (luz puntual) que sigue al haz.
 *   2. REVELADO  — al terminar el barrido, la hoja low-poly emerge
 *                  con rebote tipo spring y un halo radial detrás,
 *                  además de un destello en anillo.
 *   3. FLOTACIÓN — la hoja flota (Float de drei) y rota levemente.
 *   4. RESET     — la hoja se desvanece y el ciclo reinicia.
 *
 * - Geometría 100% procedural (sin assets externos, sin texturas/HDR).
 * - Animación con reloj interno (useFrame + refs); sin librerías DOM.
 * - Detección de WebGL / reduced-motion / CPU bajo con fallback SVG.
 * - Seguro para SSR: no se toca `window` en el nivel del módulo.
 */

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame } from "@react-three/fiber";
import { ContactShadows, Edges, Float } from "@react-three/drei";

/* ------------------------------------------------------------------ */
/* Constantes de diseño y del ciclo de animación                       */
/* ------------------------------------------------------------------ */

/** Verde botánico principal. */
const GREEN = "#42f58a";
/** Verde claro para acentos/emisivos. */
const GREEN_LIGHT = "#5eff94";
/** Acento cian para el rim light y los detalles del escáner. */
const CYAN = "#7ef2ff";
/** Luz principal cálida. */
const WARM = "#ffdfb8";

/** Duración total del ciclo (s). */
const CYCLE = 7.2;
/** Fin de la fase de escaneo (s). */
const SCAN_END = 2.8;
/** Duración del revelado con spring (s); termina en 4.3 s. */
const REVEAL_DUR = 1.5;
/** Inicio de la fase de desvanecido (s). */
const RESET_START = 6.0;
/** Duración del desvanecido (s); termina justo en CYCLE. */
const RESET_DUR = 1.2;

/** Posición Y mínima y máxima del haz durante el barrido. */
const BEAM_MIN = -1.0;
const BEAM_MAX = 0.95;
/** Cara superior del paquete (referencia del haz y del destello). */
const PKG_TOP = -0.2;
/** Altura de flotación de la hoja revelada. */
const LEAF_Y = 0.62;
/** Escala objetivo de la hoja. */
const LEAF_SCALE = 0.9;

/* ------------------------------------------------------------------ */
/* Utilidades matemáticas (puras, sin estado)                           */
/* ------------------------------------------------------------------ */

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const lerp = (a: number, b: number, u: number): number => a + (b - a) * u;
/** Interpolación suave (smoothstep) para arrancos/frenos naturalistas. */
const smooth = (u: number): number => u * u * (3 - 2 * u);

/**
 * Curva de rebote tipo spring (sin integración física): crece desde 0
 * con ligero sobreimpulso y converge a 1. Se evalúa directamente con
 * el tiempo de fase, por lo que es estable y barata.
 */
function springPop(u: number): number {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  return 1 - Math.exp(-4.6 * u) * Math.cos(7.6 * u);
}

/* ------------------------------------------------------------------ */
/* Geometría procedural de la hoja                                     */
/* ------------------------------------------------------------------ */

/**
 * Construye una hoja low-poly estilizada con BufferGeometry.
 * La hoja se genera como una tira de secciones (izquierda, nervio
 * central, derecha) a lo largo del eje Z. El nervio central se eleva
 * ligeramente para crear el pliegue característico, y el ancho sigue
 * una curva sinusoidal que converge en la punta. Al usar
 * `computeVertexNormals` + `flatShading` en el material se obtiene
 * el facetado "low-poly" sin necesidad de assets.
 */
function createLeafGeometry(): THREE.BufferGeometry {
  const SECTIONS = 9; // número de segmentos a lo largo de la hoja
  const LENGTH = 2.0; // longitud total
  const FOLD = 0.1; // altura del pliegue del nervio central

  // Anillos de 3 vértices: borde izquierdo, nervio central, borde derecho.
  const rings: THREE.Vector3[][] = [];
  for (let i = 0; i <= SECTIONS; i++) {
    const t = i / SECTIONS;
    // Perfil de ancho: cero en la base y la punta, máximo hacia el medio.
    const width =
      Math.sin(Math.PI * THREE.MathUtils.clamp(t, 0.04, 0.999)) ** 0.8 * 0.52;
    // Ligera curvatura longitudinal para que la hoja no sea perfectamente plana.
    const bend = 0.08 * Math.sin(Math.PI * t);
    const z = -LENGTH / 2 + t * LENGTH;
    const fold = FOLD * Math.sin(Math.PI * t);
    rings.push([
      new THREE.Vector3(-width, 0.02 + bend, z),
      new THREE.Vector3(0, fold + bend, z),
      new THREE.Vector3(width, 0.02 + bend, z),
    ]);
  }

  // Triangulación entre secciones consecutivas (mitad izquierda y derecha).
  const positions: number[] = [];
  for (let i = 0; i < SECTIONS; i++) {
    const [l0, c0, r0] = rings[i];
    const [l1, c1, r1] = rings[i + 1];
    const push = (v: THREE.Vector3) => positions.push(v.x, v.y, v.z);
    // Mitad izquierda (dos triángulos).
    push(l0); push(c0); push(l1);
    push(c0); push(c1); push(l1);
    // Mitad derecha (dos triángulos).
    push(c0); push(r0); push(c1);
    push(r0); push(r1); push(c1);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.computeVertexNormals();
  return geometry;
}

/* ------------------------------------------------------------------ */
/* Ciclo animado: haz, revelado, flotación y reset                     */
/* ------------------------------------------------------------------ */

/**
 * Contenedor de todo lo animado del ciclo. Toda la animación se
 * resuelve con `useFrame` mutando refs (sin setState por frame):
 *   - El haz vertical se calcula con el tiempo módulo CYCLE.
 *   - La hoja escala/funde con una curva spring determinista.
 *   - El halo radial y el destello del anillo siguen a la hoja.
 */
function ScanCycle({ leafGeometry }: { leafGeometry: THREE.BufferGeometry }) {
  // Refs del haz de escaneo.
  const beamRef = useRef<THREE.Group>(null);
  const beamCoreMat = useRef<THREE.MeshBasicMaterial>(null);
  const beamGlowMat = useRef<THREE.MeshBasicMaterial>(null);
  const beamLight = useRef<THREE.PointLight>(null);
  // Refs del destello en anillo al terminar el barrido.
  const flashRef = useRef<THREE.Mesh>(null);
  const flashMat = useRef<THREE.MeshBasicMaterial>(null);
  // Refs del halo radial detrás de la hoja.
  const haloRef = useRef<THREE.Group>(null);
  const haloDiscMat = useRef<THREE.MeshBasicMaterial>(null);
  const haloRingMat = useRef<THREE.MeshBasicMaterial>(null);
  // Refs de la hoja y sus materiales.
  const leafRef = useRef<THREE.Group>(null);
  const leafSpinRef = useRef<THREE.Group>(null);
  const leafMat = useRef<THREE.MeshPhysicalMaterial>(null);
  const veinMat = useRef<THREE.MeshStandardMaterial>(null);
  const stemMat = useRef<THREE.MeshStandardMaterial>(null);
  // Ref del material del paquete (pulso emisivo con el haz).
  const pkgMat = useRef<THREE.MeshStandardMaterial>(null);

  useFrame((state, delta) => {
    const elapsed = state.clock.elapsedTime;
    const t = elapsed % CYCLE; // tiempo normalizado dentro del ciclo

    /* ---------- Fase 1: barrido vertical del haz ---------- */
    let beamVis = 0; // visibilidad normalizada 0..1
    let beamY = BEAM_MIN;
    if (t < SCAN_END) {
      const u = t / SCAN_END;
      // Barrido con arranque/frenado suave (smoothstep).
      beamY = lerp(BEAM_MIN, BEAM_MAX, smooth(u));
      beamVis = clamp01(u / 0.08) * clamp01((1 - u) / 0.07);
    } else if (t < SCAN_END + 0.35) {
      // El haz se apaga suavemente tras completar el barrido.
      beamY = BEAM_MAX;
      beamVis = 1 - (t - SCAN_END) / 0.35;
    }
    if (beamRef.current) {
      beamRef.current.position.y = beamY;
      beamRef.current.visible = beamVis > 0.002;
    }
    if (beamCoreMat.current) beamCoreMat.current.opacity = 0.38 * beamVis;
    if (beamGlowMat.current) beamGlowMat.current.opacity = 0.14 * beamVis;
    if (beamLight.current) {
      // Glow puntual que sigue al haz sobre el paquete.
      beamLight.current.position.y = beamY;
      beamLight.current.intensity = 3.2 * beamVis;
    }
    // El paquete se enciende cuando el haz pasa cerca de su cara superior.
    if (pkgMat.current) {
      const proximity =
        t < SCAN_END
          ? Math.max(0, 1 - Math.abs(beamY - PKG_TOP) / 0.55)
          : 0;
      pkgMat.current.emissiveIntensity = 0.06 + 0.45 * proximity;
    }

    /* ---------- Destello en anillo al finalizar el escaneo ---------- */
    const flashU = clamp01((t - SCAN_END) / 0.55);
    if (flashRef.current && flashMat.current) {
      const active = t >= SCAN_END && flashU < 1;
      flashRef.current.visible = active;
      if (active) {
        const s = 0.5 + flashU * 2.2;
        flashRef.current.scale.set(s, s, 1);
        flashMat.current.opacity = 0.7 * (1 - flashU);
      }
    }

    /* ---------- Fases 2-4: revelado, flotación y reset ---------- */
    const revU = clamp01((t - SCAN_END) / REVEAL_DUR);
    const resetU = t >= RESET_START ? clamp01((t - RESET_START) / RESET_DUR) : 0;
    let leafOpacity = 0;
    let leafScale = 0;
    let lift = 0;
    if (t >= SCAN_END) {
      // Emergencia con spring + fundido rápido de opacidad.
      leafScale = LEAF_SCALE * springPop(revU);
      leafOpacity = clamp01(revU * 2.4);
      if (resetU > 0) {
        // Desvanecido: se apaga, encoge levemente y se eleva un poco.
        const f = smooth(resetU);
        leafOpacity *= 1 - f;
        leafScale *= 1 - 0.35 * f;
        lift = 0.55 * f;
      }
    }
    if (leafRef.current) {
      leafRef.current.visible = leafOpacity > 0.004;
      leafRef.current.scale.setScalar(Math.max(leafScale, 1e-4));
      leafRef.current.position.y = LEAF_Y + lift;
    }
    if (leafMat.current) {
      leafMat.current.opacity = leafOpacity;
      // Pulso muy sutil del emisivo mientras la hoja está viva.
      leafMat.current.emissiveIntensity =
        leafOpacity * (0.12 + 0.05 * Math.sin(elapsed * 2.2));
    }
    if (veinMat.current) veinMat.current.opacity = leafOpacity;
    if (stemMat.current) stemMat.current.opacity = leafOpacity;
    if (leafSpinRef.current) {
      // Rotación lenta y balanceo leve (la flotación la da el Float).
      leafSpinRef.current.rotation.y += delta * 0.4;
      leafSpinRef.current.rotation.z = 0.1 + Math.sin(elapsed * 0.7) * 0.06;
    }

    /* ---------- Halo radial detrás de la hoja ---------- */
    if (haloRef.current) {
      const haloVisible = leafOpacity > 0.004;
      haloRef.current.visible = haloVisible;
      if (haloVisible) {
        const haloScale = Math.max(
          springPop(revU) * (1 - 0.3 * smooth(resetU)),
          1e-4,
        );
        haloRef.current.scale.setScalar(haloScale);
        haloRef.current.position.y = LEAF_Y + lift;
        const pulse = 0.85 + 0.15 * Math.sin(elapsed * 2.6);
        if (haloDiscMat.current)
          haloDiscMat.current.opacity = 0.1 * leafOpacity * pulse;
        if (haloRingMat.current)
          haloRingMat.current.opacity = 0.32 * leafOpacity * pulse;
      }
    }
  });

  return (
    <>
      {/* Losa sutil: disco mate bajo el paquete. */}
      <mesh position={[0, -1.15, 0]} receiveShadow>
        <cylinderGeometry args={[1.35, 1.5, 0.1, 40]} />
        <meshStandardMaterial color="#0b1712" roughness={0.85} metalness={0.1} />
      </mesh>

      {/* Paquete genérico low-poly: caja facetada con aristas cian. */}
      <mesh position={[0, -0.65, 0]}>
        <boxGeometry args={[1.15, 0.9, 1.15]} />
        <meshStandardMaterial
          ref={pkgMat}
          color="#122419"
          emissive={GREEN}
          emissiveIntensity={0.06}
          roughness={0.55}
          metalness={0.15}
          flatShading
        />
        <Edges threshold={15} color={CYAN} />
      </mesh>

      {/* Haz/lámina de luz verde que barre verticalmente. */}
      <group ref={beamRef} visible={false}>
        {/* Núcleo brillante del haz. */}
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[2.3, 1.7]} />
          <meshBasicMaterial
            ref={beamCoreMat}
            color={GREEN_LIGHT}
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
        {/* Halo difuso que acompaña al haz (glow). */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
          <planeGeometry args={[3.0, 2.3]} />
          <meshBasicMaterial
            ref={beamGlowMat}
            color={GREEN}
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
        {/* Luz puntual verde que sigue al haz: el "glow" real. */}
        <pointLight
          ref={beamLight}
          color={GREEN_LIGHT}
          intensity={0}
          distance={5}
          decay={2}
        />
      </group>

      {/* Destello en anillo al completar el barrido. */}
      <mesh
        ref={flashRef}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, PKG_TOP + 0.03, 0]}
        visible={false}
      >
        <ringGeometry args={[0.55, 0.62, 48]} />
        <meshBasicMaterial
          ref={flashMat}
          color={CYAN}
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Halo radial detrás de la hoja (disco + anillo aditivos). */}
      <group ref={haloRef} position={[0, LEAF_Y, -0.55]} visible={false}>
        <mesh>
          <circleGeometry args={[1.05, 40]} />
          <meshBasicMaterial
            ref={haloDiscMat}
            color={GREEN}
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
        <mesh>
          <ringGeometry args={[0.98, 1.06, 48]} />
          <meshBasicMaterial
            ref={haloRingMat}
            color={GREEN_LIGHT}
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>

      {/* Hoja low-poly: escala/funde con spring, flota y rota. */}
      <group ref={leafRef} position={[0, LEAF_Y, 0]} visible={false} scale={1e-4}>
        <Float speed={1.6} rotationIntensity={0.25} floatIntensity={0.7}>
          <group ref={leafSpinRef} rotation={[-0.45, 0, 0.1]}>
            {/* Lámina de la hoja. */}
            <mesh geometry={leafGeometry}>
              <meshPhysicalMaterial
                ref={leafMat}
                color={GREEN}
                emissive={GREEN_LIGHT}
                emissiveIntensity={0.12}
                roughness={0.3}
                metalness={0.05}
                clearcoat={1}
                clearcoatRoughness={0.25}
                flatShading
                side={THREE.DoubleSide}
                transparent
                opacity={0}
              />
            </mesh>
            {/* Nervio central sutil, ligeramente más claro. */}
            <mesh position={[0, 0.1, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <boxGeometry args={[0.018, 1.85, 0.018]} />
              <meshStandardMaterial
                ref={veinMat}
                color={GREEN_LIGHT}
                emissive={GREEN_LIGHT}
                emissiveIntensity={0.5}
                roughness={0.4}
                transparent
                opacity={0}
              />
            </mesh>
            {/* Pequeño tallo en la base. */}
            <mesh position={[0, 0.02, -1.05]}>
              <cylinderGeometry args={[0.02, 0.035, 0.35, 6]} />
              <meshStandardMaterial
                ref={stemMat}
                color="#2c9e63"
                roughness={0.6}
                transparent
                opacity={0}
              />
            </mesh>
          </group>
        </Float>
      </group>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Escena completa: iluminación + piezas + sombras                     */
/* ------------------------------------------------------------------ */

/**
 * Escena completa: iluminación premium (key cálida + rim cian +
 * ambient bajo), sombra de contacto barata (frames=1) y el ciclo
 * animado de haz + hoja.
 */
function SceneContents() {
  const leafGeometry = useMemo(() => createLeafGeometry(), []);

  return (
    <>
      {/* Iluminación: ambiente bajo, key cálida frontal-derecha, rim cian trasero. */}
      <ambientLight intensity={0.22} />
      <directionalLight position={[3, 4, 2.5]} intensity={1.7} color={WARM} />
      <directionalLight position={[-3, 2, -3]} intensity={1.1} color={CYAN} />

      <ScanCycle leafGeometry={leafGeometry} />

      {/* Sombra de contacto suave y barata (se renderiza una sola vez). */}
      <ContactShadows
        position={[0, -1.22, 0]}
        opacity={0.45}
        scale={6}
        blur={2.6}
        far={3}
        frames={1}
        color="#03211a"
      />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Fallback: respaldo SVG/gradiente elegante                           */
/* ------------------------------------------------------------------ */

/**
 * Respaldo mostrado cuando WebGL no está disponible, el dispositivo
 * es de bajos recursos o el usuario prefiere movimiento reducido.
 * Dibuja de forma estática el haz de escaneo + la hoja facetada,
 * coherente con la escena 3D.
 */
function LeafFallback({ height }: { height: number }) {
  return (
    <div
      style={{
        width: "100%",
        height,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background:
          "radial-gradient(circle at 50% 42%, #0e2a1e 0%, #071711 55%, #04100b 100%)",
        overflow: "hidden",
      }}
      role="img"
      aria-label="Escáner de hoja botánica: haz de luz revelando una hoja facetada"
    >
      <svg
        viewBox="0 0 200 200"
        width={Math.min(height * 0.8, 320)}
        height={Math.min(height * 0.8, 320)}
      >
        <defs>
          <linearGradient id="leafGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={GREEN_LIGHT} />
            <stop offset="100%" stopColor="#1fae63" />
          </linearGradient>
          <linearGradient id="veinGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#b8ffd9" />
            <stop offset="100%" stopColor={GREEN} />
          </linearGradient>
          {/* Degradado vertical de la banda del haz (transparente-verde-transparente). */}
          <linearGradient id="beamGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={GREEN_LIGHT} stopOpacity="0" />
            <stop offset="50%" stopColor={GREEN_LIGHT} stopOpacity="0.8" />
            <stop offset="100%" stopColor={GREEN_LIGHT} stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Resplandor detrás de la hoja (halo). */}
        <circle cx="100" cy="88" r="58" fill={GREEN} opacity="0.1" />
        <circle cx="100" cy="88" r="42" fill={GREEN} opacity="0.12" />

        {/* Hoja facetada: dos mitades con nervio central. */}
        <polygon points="100,28 70,92 100,148" fill="url(#leafGrad)" opacity="0.95" />
        <polygon points="100,28 130,92 100,148" fill="#2fd878" opacity="0.9" />
        <polygon points="100,28 100,148" stroke="url(#veinGrad)" strokeWidth="2.5" />
        <line x1="100" y1="148" x2="100" y2="164" stroke="#2c9e63" strokeWidth="3" strokeLinecap="round" />

        {/* Haz de escaneo estático: banda luminosa horizontal sobre la hoja. */}
        <rect x="30" y="84" width="140" height="12" fill="url(#beamGrad)" />
        <line x1="30" y1="90" x2="170" y2="90" stroke={GREEN_LIGHT} strokeWidth="1.4" opacity="0.9" />

        {/* Losa y anillos del escáner. */}
        <ellipse cx="100" cy="172" rx="52" ry="10" fill="#0c1a14" />
        <ellipse cx="100" cy="170" rx="44" ry="8" fill="none" stroke={CYAN} strokeWidth="1.5" opacity="0.8" />
        <ellipse cx="100" cy="170" rx="26" ry="5" fill="none" stroke={GREEN} strokeWidth="1" opacity="0.5" />

        {/* Partículas de escaneo estáticas. */}
        <polygon points="52,60 58,54 60,62" fill={CYAN} opacity="0.85" />
        <polygon points="150,96 155,90 157,98" fill={CYAN} opacity="0.7" />
        <polygon points="138,42 142,37 144,44" fill={GREEN_LIGHT} opacity="0.8" />
      </svg>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Componente principal                                                */
/* ------------------------------------------------------------------ */

export interface LeafScene3DProps {
  /** Clases CSS opcionales para el contenedor. */
  className?: string;
  /** Altura del contenedor en píxeles (ancho siempre 100%). */
  height?: number;
}

/** Modo de render decidido tras montar (nunca en el servidor). */
type RenderMode = "pending" | "webgl" | "fallback";

/**
 * Comprueba en el cliente si el dispositivo puede renderizar la escena
 * 3D. Devuelve "fallback" si no hay WebGL, si el CPU tiene 2 núcleos o
 * menos, o si el usuario pide movimiento reducido.
 */
function detectRenderMode(): RenderMode {
  try {
    // Movimiento reducido: ir directo al respaldo estático.
    if (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return "fallback";
    }
    // Dispositivos muy limitados: el fallback evita jank.
    if ((navigator.hardwareConcurrency ?? 4) <= 2) {
      return "fallback";
    }
    // Verificación real de WebGL creando un canvas desechable.
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    return gl ? "webgl" : "fallback";
  } catch {
    return "fallback";
  }
}

/**
 * LeafScene3D
 * Ciclo 3D premium de escaneo → revelado → flotación → reset para
 * Pure Life Scanner. SSR-safe: en el servidor (y antes de montar)
 * muestra un placeholder con degradado; tras montar decide entre
 * WebGL y respaldo SVG.
 */
export default function LeafScene3D({
  className,
  height = 340,
}: LeafScene3DProps) {
  const [mode, setMode] = useState<RenderMode>("pending");
  const [visible, setVisible] = useState(true);
  const hostRef = useRef<HTMLDivElement>(null);

  // La detección de capacidades solo ocurre en el cliente.
  useEffect(() => {
    setMode(detectRenderMode());
  }, []);

  // Pausa WebGL cuando la pestaña está oculta o fuera del viewport (ahorro
  // térmico y de batería en pantallas LTPO 120 Hz y GPUs ARM Mali/Adreno).
  useEffect(() => {
    const el = hostRef.current;
    let inView = true;
    const sync = () => setVisible(!document.hidden && inView);
    document.addEventListener("visibilitychange", sync);
    const io =
      el && typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(([entry]) => {
            inView = entry.isIntersecting;
            sync();
          })
        : null;
    if (el && io) io.observe(el);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      io?.disconnect();
    };
  }, []);

  return (
    <div
      ref={hostRef}
      className={className}
      style={{
        width: "100%",
        height,
        position: "relative",
        overflow: "hidden",
        background: "transparent",
        contain: "layout paint style",
      }}
    >
      {mode === "fallback" && <LeafFallback height={height} />}

      {mode === "webgl" && (
        <Canvas
          frameloop={visible ? "always" : "never"}
          dpr={[1, 2]}
          camera={{ position: [0, 1.05, 4.8], fov: 36 }}
          gl={{
            antialias: true,
            alpha: true,
            powerPreference: "high-performance",
            precision: "mediump",
            stencil: false,
            preserveDrawingBuffer: false,
          }}
          style={{ width: "100%", height: "100%" }}
        >
          <Suspense fallback={null}>
            <SceneContents />
          </Suspense>
        </Canvas>
      )}

      {/* Placeholder mínimo mientras se decide el modo (también es lo
          que se renderiza durante el SSR, sin tocar window). */}
      {mode === "pending" && (
        <div
          aria-hidden
          style={{
            width: "100%",
            height: "100%",
            background:
              "radial-gradient(circle at 50% 42%, #0e2a1e 0%, #071711 60%, transparent 100%)",
          }}
        />
      )}
    </div>
  );
}