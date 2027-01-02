"use client";

import { forwardRef, Fragment, type ReactNode } from "react";
import { motion, type HTMLMotionProps } from "motion/react";
import type { Tone } from "@/lib/client/nutritionView";

export interface ButtonProps extends Omit<HTMLMotionProps<"button">, "children"> {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  fullWidth?: boolean;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  children: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = "primary", size = "md", fullWidth = false, loading = false, leftIcon, rightIcon, children, className = "", style, disabled, ...props }, ref) => {
    const baseStyle = {
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      borderRadius: 9999,
      fontWeight: 650,
      fontFamily: "inherit",
      border: "none",
      cursor: disabled || loading ? "not-allowed" : "pointer",
      touchAction: "manipulation",
      transition: "transform 160ms cubic-bezier(0.22,1,0.36,1), background-color 160ms, border-color 160ms, opacity 160ms",
      opacity: disabled || loading ? 0.6 : 1,
      width: fullWidth ? "100%" : "auto",
    } as React.CSSProperties;

    const sizeStyles = {
      sm: { minHeight: 36, padding: "0px 16px", fontSize: 13 },
      md: { minHeight: 44, padding: "0px 20px", fontSize: 14 },
      lg: { minHeight: 52, padding: "0px 28px", fontSize: 16 },
    }[size];

    const variantStyles = {
      primary: {
        background: "linear-gradient(135deg, #6dff9f 0%, #3ee884 100%)",
        color: "#05230f",
        boxShadow: "inset 0 1px 0 rgba(255,255,255,0.45), 0 8px 22px -10px rgba(94,255,148,0.75), 0 2px 6px rgba(0,0,0,0.28)",
      },
      secondary: { background: "transparent", color: "#f8fffb", border: "1px solid rgba(248,255,251,0.24)" },
      ghost: { background: "transparent", color: "#c4e4d8" },
      danger: { background: "rgba(255,94,107,0.14)", color: "#ff5e6b", border: "1px solid rgba(255,94,107,0.3)" },
    }[variant];

    return (
      <motion.button
        ref={ref}
        style={{ ...baseStyle, ...sizeStyles, ...variantStyles, ...style }}
        className={className}
        disabled={disabled || loading}
        whileTap={{ scale: 0.98 }}
        whileHover={{ scale: variant !== "ghost" ? 1.02 : 1, y: variant !== "ghost" ? -2 : 0 }}
        {...props}
      >
        {loading ? (
          <svg width="18" height="18" viewBox="0 0 24 24" style={{ animation: "spin 1s linear infinite" }}>
            <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" fill="none" strokeDasharray="31.4 31.4" strokeLinecap="round" />
          </svg>
        ) : (
          <Fragment>
            {leftIcon && <span style={{ display: "flex" }}>{leftIcon}</span>}
            <span>{children}</span>
            {rightIcon && <span style={{ display: "flex" }}>{rightIcon}</span>}
          </Fragment>
        )}
      </motion.button>
    );
  }
);

Button.displayName = "Button";

export interface CardProps {
  children: ReactNode;
  className?: string;
  style?: React.CSSProperties;
  elevated?: boolean;
  interactive?: boolean;
  onClick?: () => void;
}

export function Card({ children, className = "", style, elevated = false, interactive = false, onClick }: CardProps) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 14, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 260, damping: 22, mass: 0.7 }}
      style={{
        background: "linear-gradient(160deg, rgba(255,255,255,0.085) 0%, rgba(255,255,255,0.035) 46%, rgba(255,255,255,0.02) 100%)",
        border: "1px solid rgba(248,255,251,0.12)",
        borderRadius: 26,
        boxShadow: elevated
          ? "inset 0 1px 0 rgba(255,255,255,0.12), 0 3px 8px rgba(0,0,0,0.32), 0 28px 60px -26px rgba(0,0,0,0.8)"
          : "inset 0 1px 0 rgba(255,255,255,0.07), 0 2px 5px rgba(0,0,0,0.26), 0 16px 36px -22px rgba(0,0,0,0.65)",
        cursor: interactive ? "pointer" : "default",
        transition: "transform 200ms cubic-bezier(0.22,1,0.36,1), box-shadow 200ms",
        ...style,
      }}
      whileTap={{ scale: interactive ? 0.985 : 1 }}
      whileHover={{
        y: interactive ? -3 : 0,
        boxShadow: elevated
          ? "inset 0 1px 0 rgba(255,255,255,0.08), 0 4px 10px rgba(0,0,0,0.34), 0 32px 68px -26px rgba(0,0,0,0.8)"
          : "inset 0 1px 0 rgba(255,255,255,0.06), 0 2px 6px rgba(0,0,0,0.3), 0 20px 42px -22px rgba(0,0,0,0.7)",
      }}
      onClick={onClick}
    >
      {children}
    </motion.div>
  );
}

export interface ChipProps {
  children: ReactNode;
  variant?: "default" | "success" | "warning" | "danger" | "info";
  size?: "sm" | "md";
  className?: string;
  style?: React.CSSProperties;
}

export function Chip({ children, variant = "default", size = "md", className = "", style }: ChipProps) {
  const variantStyles = {
    default: { background: "rgba(255,255,255,0.06)", border: "1px solid rgba(248,255,251,0.2)", color: "#c4e4d8" },
    success: { background: "rgba(66,245,138,0.16)", border: "1px solid #42f58a", color: "#42f58a" },
    warning: { background: "rgba(255,191,61,0.18)", border: "1px solid #ffbf3d", color: "#ffbf3d" },
    danger: { background: "rgba(255,94,107,0.16)", border: "1px solid #ff5e6b", color: "#ff5e6b" },
    info: { background: "rgba(61,214,255,0.16)", border: "1px solid #3dd6ff", color: "#3dd6ff" },
  }[variant];

  const sizeStyles = {
    sm: { padding: "2px 8px", fontSize: 11, borderRadius: 9999 },
    md: { padding: "4px 10px", fontSize: 12, borderRadius: 9999 },
  }[size];

  return (
    <span
      className={className}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        fontWeight: 600,
        lineHeight: 1.2,
        whiteSpace: "nowrap",
        ...variantStyles,
        ...sizeStyles,
        ...style,
      }}
    >
      {children}
    </span>
  );
}

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  size?: "sm" | "md" | "lg" | "full";
}

export function Modal({ open, onClose, title, children, size = "md" }: ModalProps) {
  if (!open) return null;

  const sizeStyles = {
    sm: { maxWidth: 360 },
    md: { maxWidth: 480 },
    lg: { maxWidth: 640 },
    full: { maxWidth: "95vw" },
  }[size];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? "modal-title" : undefined}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 100,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        background: "rgba(5,25,20,0.62)",
      }}
    >
      <motion.div
        onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        transition={{ type: "spring", stiffness: 400, damping: 28 }}
        style={{
          width: "100%",
          ...sizeStyles,
          background: "linear-gradient(165deg, rgba(23,57,47,0.97) 0%, rgba(15,40,33,0.97) 100%)",
          border: "1px solid rgba(248,255,251,0.14)",
          borderRadius: 26,
          boxShadow: "0 30px 70px -24px rgba(0,0,0,0.8)",
          overflow: "hidden",
        }}
      >
        {title && (
          <div style={{ padding: "16px 20px", borderBottom: "1px solid rgba(248,255,251,0.12)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <h2 id="modal-title" style={{ fontSize: 18, fontWeight: 650, color: "#f8fffb" }}>{title}</h2>
            <button onClick={onClose} style={{ width: 36, height: 36, borderRadius: 9999, background: "rgba(255,255,255,0.06)", border: "1px solid rgba(248,255,251,0.12)", color: "#c4e4d8", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }} aria-label="Cerrar">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
            </button>
          </div>
        )}
        <div style={{ padding: 20 }}>{children}</div>
      </motion.div>
    </motion.div>
  );
}

export interface ToastProps {
  message: string;
  type?: "info" | "success" | "warning" | "error";
  onClose: () => void;
}

export function Toast({ message, type = "info", onClose }: ToastProps) {
  const typeStyles = {
    info: { background: "rgba(61,214,255,0.16)", border: "1px solid #3dd6ff", iconColor: "#3dd6ff" },
    success: { background: "rgba(66,245,138,0.16)", border: "1px solid #42f58a", iconColor: "#42f58a" },
    warning: { background: "rgba(255,191,61,0.18)", border: "1px solid #ffbf3d", iconColor: "#ffbf3d" },
    error: { background: "rgba(255,94,107,0.16)", border: "1px solid #ff5e6b", iconColor: "#ff5e6b" },
  }[type];

  return (
    <motion.div
      initial={{ opacity: 0, y: 20, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -10, scale: 0.97 }}
      style={{
        position: "fixed",
        bottom: 24,
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 9999,
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "12px 16px",
        borderRadius: 9999,
        fontSize: 13,
        fontWeight: 500,
        color: "#f8fffb",
        boxShadow: "0 12px 32px rgba(0,0,0,0.24)",
        ...typeStyles,
      }}
      role="status"
      aria-live="polite"
    >
      <span>{message}</span>
      <button onClick={onClose} style={{ width: 28, height: 28, borderRadius: 9999, background: "rgba(255,255,255,0.1)", border: "none", color: "#f8fffb", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }} aria-label="Cerrar">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </motion.div>
  );
}

export interface TabsProps {
  tabs: { id: string; label: string; icon?: ReactNode }[];
  activeTab: string;
  onChange: (id: string) => void;
  className?: string;
}

export function Tabs({ tabs, activeTab, onChange, className = "" }: TabsProps) {
  return (
    <div
      className={className}
      style={{
        display: "flex",
        gap: 4,
        background: "rgba(10,31,26,0.86)",
        border: "1px solid rgba(248,255,251,0.12)",
        borderRadius: 16,
        padding: 4,
        overflowX: "auto",
        scrollbarWidth: "none",
        WebkitOverflowScrolling: "touch",
      }}
      role="tablist"
    >
      {tabs.map((tab) => (
        <button
          key={tab.id}
          role="tab"
          aria-selected={activeTab === tab.id}
          onClick={() => onChange(tab.id)}
          style={{
            flex: "1 0 auto",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            padding: "9px 12px",
            borderRadius: 12,
            fontSize: 12.5,
            fontWeight: activeTab === tab.id ? 700 : 600,
            color: activeTab === tab.id ? "#05230f" : "#c4e4d8",
            background: activeTab === tab.id ? "linear-gradient(135deg, #6dff9f, #3ee884)" : "transparent",
            boxShadow: activeTab === tab.id ? "0 6px 16px -8px rgba(94,255,148,0.7)" : "none",
            border: "none",
            cursor: "pointer",
            whiteSpace: "nowrap",
            transition: "background 150ms, color 150ms, transform 150ms",
            minHeight: 42,
          }}
          onMouseDown={(e) => e.preventDefault()}
        >
          {tab.icon && <span style={{ display: "flex", flexShrink: 0 }}>{tab.icon}</span>}
          {tab.label}
        </button>
      ))}
    </div>
  );
}

const TONE_COLORS: Record<Tone, { bg: string; border: string; color: string }> = {
  botanical: { bg: "rgba(66,245,138,0.16)", border: "#42f58a", color: "#42f58a" },
  amber: { bg: "rgba(255,191,61,0.16)", border: "#ffbf3d", color: "#ffbf3d" },
  crimson: { bg: "rgba(255,94,107,0.16)", border: "#ff5e6b", color: "#ff5e6b" },
  coral: { bg: "rgba(255,138,101,0.16)", border: "#ff8a65", color: "#ff8a65" },
  cyan: { bg: "rgba(61,214,255,0.16)", border: "#3dd6ff", color: "#3dd6ff" },
  indigo: { bg: "rgba(124,124,255,0.18)", border: "#8b8bff", color: "#8b8bff" },
  neutral: { bg: "rgba(255,255,255,0.06)", border: "rgba(248,255,251,0.2)", color: "#c4e4d8" },
};

export interface ToneChipProps {
  children: ReactNode;
  tone?: Tone;
  className?: string;
  style?: React.CSSProperties;
}

export function ToneChip({ children, tone = "neutral", className = "", style }: ToneChipProps) {
  const c = TONE_COLORS[tone] ?? TONE_COLORS.neutral;
  return (
    <span
      className={className}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        padding: "3px 10px",
        borderRadius: 9999,
        fontSize: 11,
        fontWeight: 650,
        whiteSpace: "nowrap",
        background: c.bg,
        border: `1px solid ${c.border}`,
        color: c.color,
        ...style,
      }}
    >
      {children}
    </span>
  );
}

export interface EmptyNoteProps {
  children: ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

export function EmptyNote({ children, className = "", style }: EmptyNoteProps) {
  return (
    <p
      className={className}
      style={{ fontSize: 13, lineHeight: 1.7, color: "#8ab9a8", margin: 0, ...style }}
    >
      {children}
    </p>
  );
}