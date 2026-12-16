import type { Project } from 'libopenlaser/project';

export const CARD_DPI = 600;

export const defaultCard = {
  width: 86,
  height: 54,
  dpi: CARD_DPI,
  frequency: 30,
  preset: 'cards',
  calibration: {
    field: 175,
    swapXY: true,
    flipX: true,
    flipY: false,
    scale: [0.844, 0.778],
    bulge: [0.053, -0.024],
    trapezoid: [-0.003, 0.002],
  },
} satisfies Project['card'];

export function cardDimensions(project: Project | null) {
  return project?.card ? { ...project.card, dpi: CARD_DPI, preset: 'cards' } : defaultCard;
}
