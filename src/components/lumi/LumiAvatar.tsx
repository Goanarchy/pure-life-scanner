"use client";

import { useEffect, useId, useState, type RefObject } from "react";
import { motion } from "motion/react";
import type { LumiMood } from "@/lib/lumi/state";

interface LumiAvatarProps {
  mood: LumiMood;
  size?: number;
  reducedMotion?: boolean;
  eyeGroupRef?: RefObject<SVGGElement | null>;
  className?: string;
}

const MOOD_ACCENT: Record<LumiMood, { core: string; leaf: string; rim: string; eye: string; cheek: string }> = {
  idle: { core: "#5eff94", leaf: "#5eff94", rim: "#72ffb0", eye: "#5eff94", cheek: "#3dd6ff" },
  wave: { core: "#5eff94", leaf: "#6effa2", rim: "#86ffc0", eye: "#6effa2", cheek: "#5eff94" },
  curious: { core: "#4df5a8", leaf: "#3dd6ff", rim: "#64f0ff", eye: "#66f2ff", cheek: "#3dd6ff" },
  scanning: { core: "#3dd6ff", leaf: "#3dd6ff", rim: "#70e4ff", eye: "#5ef2ff", cheek: "#3dd6ff" },
  happy: { core: "#5eff94", leaf: "#66ff9e", rim: "#8affbe", eye: "#6effa2", cheek: "#73ffbb" },
  celebrate: { core: "#6effa2", leaf: "#7dffad", rim: "#a6ffcb", eye: "#8cffb8", cheek: "#ffdf6b" },
  cautious: { core: "#ffbf3d", leaf: "#ffbf3d", rim: "#ffd470", eye: "#ffd066", cheek: "#ff9b42" },
  alert: { core: "#ff5e6b", leaf: "#ff7466", rim: "#ff8c95", eye: "#ff7a85", cheek: "#ff5e6b" },
  profile_guard: { core: "#ff4757", leaf: "#ff5e6b", rim: "#ff7f8b", eye: "#ff7a85", cheek: "#ff4757" },
  sleep: { core: "#38b377", leaf: "#42a878", rim: "#56c993", eye: "#6ad1a0", cheek: "#44a889" },
  blush: { core: "#5eff94", leaf: "#ff9ec4", rim: "#a8ffcf", eye: "#6effa2", cheek: "#ff82b2" },
};

/**
 * Avatar vectorial de alta calidad de Lumi — inspirado directamente en los
 * renders 3D de docs/mascot/art/. GPU-only (transform/opacity), sin WebGL.
 */
export function LumiAvatar({ mood, size = 56, reducedMotion = false, eyeGroupRef, className }: LumiAvatarProps) {
  const uid = useId().replace(/:/g, "");
  const palette = MOOD_ACCENT[mood];
  const [blinking, setBlinking] = useState(false);

  // Parpadeo natural orgánico cada 3.5–7.2 s (con doble parpadeo ocasional)
  useEffect(() => {
    if (reducedMotion || mood === "sleep" || mood === "celebrate" || mood === "wave" || mood === "blush") {
      setBlinking(false);
      return;
    }
    let timeoutId: number | null = null;
    let unblinkId: number | null = null;
    const schedule = () => {
      const wait = 3400 + Math.random() * 3800;
      timeoutId = window.setTimeout(() => {
        setBlinking(true);
        unblinkId = window.setTimeout(() => {
          setBlinking(false);
          if (Math.random() < 0.16) {
            window.setTimeout(() => {
              setBlinking(true);
              window.setTimeout(() => setBlinking(false), 110);
            }, 130);
          }
          schedule();
        }, 120);
      }, wait);
    };
    schedule();
    return () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      if (unblinkId !== null) window.clearTimeout(unblinkId);
    };
  }, [mood, reducedMotion]);

  const shellGrad = `lumi-shell-${uid}`;
  const coreGrad = `lumi-core-${uid}`;
  const visorGrad = `lumi-visor-${uid}`;
  const leafGrad = `lumi-leaf-${uid}`;
  const glossGrad = `lumi-gloss-${uid}`;

  const bodyBob = reducedMotion
    ? undefined
    : mood === "celebrate"
      ? { y: [0, -7, 0, -4, 0], scaleY: [1, 1.05, 0.96, 1.03, 1] }
      : mood === "profile_guard"
        ? { x: [0, -2, 2, -1.5, 1.5, 0], y: [0, -2, 0] }
        : mood === "sleep"
          ? { y: [0, 2, 0] }
          : { y: [0, -3.5, 0] };

  const bodyTransition = reducedMotion
    ? undefined
    : mood === "celebrate"
      ? { duration: 1.5, repeat: Infinity, ease: "easeInOut" as const }
      : mood === "profile_guard"
        ? { duration: 0.75, repeat: Infinity, repeatDelay: 1.4, ease: "easeInOut" as const }
        : { duration: mood === "sleep" ? 4.4 : 3.2, repeat: Infinity, ease: "easeInOut" as const };

  const antennaTiltL =
    mood === "curious" ? -14 : mood === "cautious" ? -20 : mood === "sleep" ? -24 : mood === "celebrate" ? -6 : -4;
  const antennaTiltR =
    mood === "curious" ? 18 : mood === "cautious" ? 20 : mood === "sleep" ? 24 : mood === "celebrate" ? 6 : 4;

  const isScanning = mood === "scanning";
  const isHappyArc = mood === "happy" || mood === "wave" || mood === "blush";

  return (
    <svg
      viewBox="0 0 120 132"
      width={size}
      height={Math.round(size * 1.1)}
      className={className}
      aria-hidden="true"
      style={{ display: "block", overflow: "visible" }}
    >
      <defs>
        <radialGradient id={shellGrad} cx="42%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#d8fff0" stopOpacity="0.92" />
          <stop offset="32%" stopColor="#4ec996" stopOpacity="0.68" />
          <stop offset="72%" stopColor="#124a3a" stopOpacity="0.88" />
          <stop offset="100%" stopColor="#07221b" stopOpacity="0.96" />
        </radialGradient>

        <radialGradient id={coreGrad} cx="50%" cy="55%" r="50%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.92" />
          <stop offset="35%" stopColor={palette.core} stopOpacity="0.88" />
          <stop offset="100%" stopColor={palette.core} stopOpacity="0" />
        </radialGradient>

        <linearGradient id={visorGrad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0f2922" />
          <stop offset="35%" stopColor="#05130f" />
          <stop offset="100%" stopColor="#030c09" />
        </linearGradient>

        <linearGradient id={leafGrad} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" stopColor="#0e4535" stopOpacity="0.9" />
          <stop offset="55%" stopColor={palette.leaf} stopOpacity="0.86" />
          <stop offset="100%" stopColor="#e8fff5" stopOpacity="0.92" />
        </linearGradient>

        <linearGradient id={glossGrad} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.5" />
          <stop offset="45%" stopColor="#ffffff" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Halo de propulsión inferior */}
      <motion.ellipse
        cx="60"
        cy="120"
        rx="26"
        ry="5.5"
        fill="none"
        stroke={palette.core}
        strokeWidth="2.8"
        opacity={mood === "sleep" ? 0.35 : 0.78}
        animate={reducedMotion ? undefined : { scaleX: [0.92, 1.07, 0.92], opacity: mood === "sleep" ? [0.25, 0.42, 0.25] : [0.6, 0.9, 0.6] }}
        transition={reducedMotion ? undefined : { duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
        style={{ transformOrigin: "60px 120px" }}
      />
      <ellipse cx="60" cy="120" rx="18" ry="3.2" fill={palette.core} opacity={mood === "sleep" ? 0.14 : 0.28} />

      {/* Cuerpo principal animado */}
      <motion.g animate={bodyBob} transition={bodyTransition} style={{ transformOrigin: "60px 72px" }}>
        {/* Antenas de brote (hojas gemelas) */}
        <motion.g
          animate={{ rotate: antennaTiltL }}
          transition={{ type: "spring", stiffness: 220, damping: 16 }}
          style={{ transformOrigin: "50px 30px" }}
        >
          <path d="M51 31 C45 14, 29 9, 25 14 C23 19, 34 30, 50 31 Z" fill={`url(#${leafGrad})`} stroke={palette.rim} strokeWidth="0.9" strokeOpacity="0.7" />
          <path d="M48 29 C41 21, 33 17, 29 16" fill="none" stroke="#eafff5" strokeWidth="1.1" strokeOpacity="0.55" strokeLinecap="round" />
        </motion.g>
        <motion.g
          animate={{ rotate: antennaTiltR }}
          transition={{ type: "spring", stiffness: 220, damping: 16 }}
          style={{ transformOrigin: "70px 30px" }}
        >
          <path d="M69 31 C75 14, 91 9, 95 14 C97 19, 86 30, 70 31 Z" fill={`url(#${leafGrad})`} stroke={palette.rim} strokeWidth="0.9" strokeOpacity="0.7" />
          <path d="M72 29 C79 21, 87 17, 91 16" fill="none" stroke="#eafff5" strokeWidth="1.1" strokeOpacity="0.55" strokeLinecap="round" />
        </motion.g>

        {/* Manos flotantes (pill) */}
        <motion.ellipse
          cx="18"
          cy={mood === "wave" || mood === "celebrate" ? 58 : 74}
          rx="7"
          ry="13"
          transform={`rotate(${mood === "wave" ? -28 : mood === "celebrate" ? -38 : 18} 18 ${mood === "wave" || mood === "celebrate" ? 58 : 74})`}
          fill={`url(#${shellGrad})`}
          stroke={palette.rim}
          strokeWidth="0.9"
          strokeOpacity="0.65"
          animate={
            reducedMotion
              ? undefined
              : mood === "wave"
                ? { rotate: [-12, 16, -12] }
                : mood === "celebrate"
                  ? { y: [0, -6, 0] }
                  : { y: [0, -2, 0] }
          }
          transition={
            reducedMotion
              ? undefined
              : { duration: mood === "wave" ? 0.65 : 2.8, repeat: Infinity, ease: "easeInOut" }
          }
          style={{ transformOrigin: "18px 66px" }}
        />

        <motion.ellipse
          cx="102"
          cy={mood === "celebrate" ? 56 : mood === "scanning" ? 66 : 74}
          rx="7"
          ry="13"
          transform={`rotate(${mood === "celebrate" ? 36 : mood === "scanning" ? 28 : -18} 102 ${mood === "celebrate" ? 56 : mood === "scanning" ? 66 : 74})`}
          fill={`url(#${shellGrad})`}
          stroke={palette.rim}
          strokeWidth="0.9"
          strokeOpacity="0.65"
          animate={reducedMotion ? undefined : { y: [0, 2.2, 0] }}
          transition={reducedMotion ? undefined : { duration: 3, repeat: Infinity, ease: "easeInOut" }}
        />

        {/* Silueta pear/capsule glassmórfica */}
        <path
          d="M60 25 C84 25, 95 45, 96 72 C97 96, 82 108, 60 108 C38 108, 23 96, 24 72 C25 45, 36 25, 60 25 Z"
          fill={`url(#${shellGrad})`}
          stroke={palette.rim}
          strokeWidth="1.4"
          strokeOpacity="0.72"
        />

        {/* Núcleo luminoso interno */}
        <motion.circle
          cx="60"
          cy="82"
          r="21"
          fill={`url(#${coreGrad})`}
          animate={reducedMotion ? undefined : { opacity: mood === "sleep" ? [0.35, 0.55, 0.35] : [0.65, 0.96, 0.65], scale: [0.95, 1.04, 0.95] }}
          transition={reducedMotion ? undefined : { duration: mood === "sleep" ? 4.4 : 2.6, repeat: Infinity, ease: "easeInOut" }}
          style={{ transformOrigin: "60px 82px" }}
        />

        {/* Brillo especular superior del caparazón */}
        <ellipse cx="47" cy="34" rx="16" ry="7" fill={`url(#${glossGrad})`} transform="rotate(-14 47 34)" />

        {/* Visor OLED oscuro brillante */}
        <rect x="33" y="39" width="54" height="35" rx="15" fill={`url(#${visorGrad})`} stroke={palette.rim} strokeWidth="0.9" strokeOpacity="0.35" />
        {/* Reflejo curvo del cristal del visor */}
        <path d="M40 43 C49 39, 71 39, 80 43 C72 47, 48 47, 40 43 Z" fill="#ffffff" opacity="0.14" />

        {/* Ojos y expresiones (grupo con ref para eye-tracking sin re-renders) */}
        <g ref={eyeGroupRef}>
          {/* Mejillas */}
          <ellipse cx="43" cy="63" rx="4.2" ry="2.2" fill={palette.cheek} opacity={mood === "blush" ? 0.68 : 0.28} />
          <ellipse cx="77" cy="63" rx="4.2" ry="2.2" fill={palette.cheek} opacity={mood === "blush" ? 0.68 : 0.28} />

          {mood === "sleep" || blinking ? (
            <>
              <path d="M44 56 Q49 59 54 56" fill="none" stroke={palette.eye} strokeWidth="2.8" strokeLinecap="round" />
              <path d="M66 56 Q71 59 76 56" fill="none" stroke={palette.eye} strokeWidth="2.8" strokeLinecap="round" />
            </>
          ) : isHappyArc ? (
            <>
              <path d="M43 58 Q49 50 55 58" fill="none" stroke={palette.eye} strokeWidth="3.2" strokeLinecap="round" />
              <path d="M65 58 Q71 50 77 58" fill="none" stroke={palette.eye} strokeWidth="3.2" strokeLinecap="round" />
            </>
          ) : mood === "celebrate" ? (
            <>
              <path d="M49 49 L51 54 L56 56 L51 58 L49 63 L47 58 L42 56 L47 54 Z" fill={palette.eye} />
              <path d="M71 49 L73 54 L78 56 L73 58 L71 63 L69 58 L64 56 L69 54 Z" fill={palette.eye} />
            </>
          ) : mood === "curious" ? (
            <>
              <rect x="45" y="50" width="7" height="10" rx="3.5" fill={palette.eye} />
              <rect x="66" y="52" width="8.5" height="8.5" rx="4.25" fill={palette.eye} />
              <path d="M43 47 Q49 44 53 46" fill="none" stroke={palette.eye} strokeWidth="1.8" strokeLinecap="round" opacity="0.8" />
            </>
          ) : mood === "cautious" || mood === "alert" || mood === "profile_guard" ? (
            <>
              <circle cx="49" cy="56" r="4.4" fill={palette.eye} />
              <circle cx="71" cy="56" r="4.4" fill={palette.eye} />
              <path d="M44 48 L54 50" fill="none" stroke={palette.eye} strokeWidth="2.1" strokeLinecap="round" />
              <path d="M76 48 L66 50" fill="none" stroke={palette.eye} strokeWidth="2.1" strokeLinecap="round" />
            </>
          ) : isScanning ? (
            <motion.g
              animate={reducedMotion ? undefined : { x: [-4, 4, -4] }}
              transition={reducedMotion ? undefined : { duration: 1.2, repeat: Infinity, ease: "easeInOut" }}
            >
              <rect x="45" y="52" width="8" height="7" rx="3.5" fill={palette.eye} />
              <rect x="67" y="52" width="8" height="7" rx="3.5" fill={palette.eye} />
            </motion.g>
          ) : (
            <>
              <rect x="45" y="49" width="7.2" height="11.5" rx="3.6" fill={palette.eye} />
              <rect x="67.8" y="49" width="7.2" height="11.5" rx="3.6" fill={palette.eye} />
              <circle cx="47.2" cy="52" r="1.4" fill="#ffffff" opacity="0.7" />
              <circle cx="70" cy="52" r="1.4" fill="#ffffff" opacity="0.7" />
            </>
          )}

          {/* Boca */}
          {mood === "cautious" || mood === "alert" || mood === "profile_guard" ? (
            <path d="M56 66 Q60 63 64 66" fill="none" stroke={palette.eye} strokeWidth="2.2" strokeLinecap="round" />
          ) : mood === "curious" ? (
            <circle cx="60" cy="65" r="2.2" fill="none" stroke={palette.eye} strokeWidth="2" />
          ) : mood === "sleep" ? (
            <path d="M57 65 Q60 66.8 63 65" fill="none" stroke={palette.eye} strokeWidth="1.9" strokeLinecap="round" opacity="0.85" />
          ) : (
            <path d="M54 63 Q60 68.5 66 63" fill="none" stroke={palette.eye} strokeWidth="2.4" strokeLinecap="round" />
          )}
        </g>

        {/* Anillo óptico flotante lateral */}
        <motion.g
          animate={
            reducedMotion
              ? undefined
              : isScanning
                ? { scale: [1, 1.22, 1], opacity: [0.85, 1, 0.85] }
                : { y: [0, -3, 0], rotate: [0, 8, 0] }
          }
          transition={
            reducedMotion
              ? undefined
              : { duration: isScanning ? 1.1 : 3.4, repeat: Infinity, ease: "easeInOut" }
          }
          style={{ transformOrigin: "106px 46px" }}
        >
          <circle cx="106" cy="46" r="8.5" fill="none" stroke={palette.core} strokeWidth="2" opacity="0.88" />
          <circle cx="106" cy="46" r="4.8" fill="none" stroke="#eafff5" strokeWidth="0.9" opacity="0.6" />
        </motion.g>

        {/* Destellos de celebración */}
        {mood === "celebrate" && !reducedMotion && (
          <>
            <motion.circle cx="19" cy="30" r="2.2" fill="#8cffb8" animate={{ opacity: [0, 1, 0], scale: [0.5, 1.3, 0.5] }} transition={{ duration: 1.2, repeat: Infinity }} />
            <motion.circle cx="99" cy="24" r="2.4" fill="#ffdf6b" animate={{ opacity: [0, 1, 0], scale: [0.5, 1.3, 0.5] }} transition={{ duration: 1.4, delay: 0.3, repeat: Infinity }} />
            <motion.circle cx="28" cy="18" r="1.6" fill="#3dd6ff" animate={{ opacity: [0, 1, 0], scale: [0.5, 1.3, 0.5] }} transition={{ duration: 1.1, delay: 0.5, repeat: Infinity }} />
          </>
        )}

        {/* Burbujas suaves al dormir */}
        {mood === "sleep" && !reducedMotion && (
          <>
            <motion.circle cx="88" cy="28" r="3" fill={palette.core} opacity="0.5" animate={{ y: [0, -14], opacity: [0.6, 0] }} transition={{ duration: 2.6, repeat: Infinity }} />
            <motion.circle cx="96" cy="36" r="2" fill={palette.core} opacity="0.4" animate={{ y: [0, -12], opacity: [0.5, 0] }} transition={{ duration: 2.2, delay: 0.9, repeat: Infinity }} />
          </>
        )}
      </motion.g>
    </svg>
  );
}

export default LumiAvatar;
