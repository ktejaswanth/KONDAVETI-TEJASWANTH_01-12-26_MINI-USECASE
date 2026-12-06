/**
 * Shared TrayTrack Smart Kitchen design tokens.
 * Dark charcoal surfaces, emerald (#2ECC71) operational accents,
 * and warm amber kitchen lighting highlights.
 */

export const DESIGN_TOKENS = {
  colors: {
    bgPrimary: "#090d0b",
    bgSecondary: "#0e1512",
    sidebarBg: "linear-gradient(180deg, #0b1812 0%, #09120e 55%, #07100c 100%)",
    glassSurface: "rgba(15, 22, 19, 0.78)",
    glassSurfaceHover: "rgba(21, 32, 27, 0.88)",
    glassBorder: "rgba(255, 255, 255, 0.10)",
    glassBorderActive: "rgba(46, 204, 113, 0.45)",
    emerald: "#2ECC71",
    emeraldBright: "#4ADE80",
    emeraldDeep: "#16A34A",
    emeraldGlow: "rgba(46, 204, 113, 0.25)",
    amber: "#F59E0B",
    amberSoft: "rgba(245, 158, 11, 0.16)",
    danger: "#EF4444",
    textPrimary: "#F8FAFC",
    textSecondary: "#CBD5E1",
    textMuted: "#94A3B8",
  },
  radii: {
    card: "18px",
    pill: "9999px",
    control: "12px",
  },
  chartColors: {
    palette: ["#2ECC71", "#38BDF8", "#F59E0B", "#A78BFA", "#34D399", "#FB7185"],
    grid: "rgba(148, 163, 184, 0.14)",
    axisText: "#94A3B8",
    tooltipBg: "#0f1713",
    tooltipBorder: "rgba(46, 204, 113, 0.35)",
  },
} as const;
