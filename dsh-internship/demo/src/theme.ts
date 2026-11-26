import { Easing } from 'remotion'

export const theme = {
  bg: '#0c1426', panel: '#111e34', lightPanel: '#192942', edge: '#30435e',
  text: '#edf3fc', muted: '#aabbcf', blue: '#7fa7ff', gray: '#8799b2', gold: '#ffc779',
  type: 'Inter, "Microsoft YaHei UI", "Microsoft YaHei", sans-serif',
  mono: 'Consolas, "Microsoft YaHei UI", monospace',
  ease: { out: Easing.bezier(.16, 1, .3, 1), inOut: Easing.bezier(.75, 0, .25, 1) },
  spring: { damping: 22, stiffness: 140, mass: .8 },
} as const
