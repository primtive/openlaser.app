import { cardDimensions } from '../engraving/card';
import { editor } from './editor.svelte';

export function currentBed() {
  const { width, height } = cardDimensions(editor.project);
  return { width, height, originCorner: editor.project?.designCorner ?? 'bl' } as const;
}
