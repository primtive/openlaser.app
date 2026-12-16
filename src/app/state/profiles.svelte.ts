import { defaultMachineProfile } from 'libopenlaser/project';
import { editor } from './editor.svelte';
import { cardDimensions } from '../engraving/card';

export const lassard = defaultMachineProfile({
  id: 'lassard-f254', name: 'Lassard F254', bedWidth: 86, bedHeight: 54,
  originCorner: 'bl', speedUnit: 'mm/s', supportsAirAssist: false,
});

export const profiles = {
  get active() {
    const { width, height } = cardDimensions(editor.project);
    return { ...lassard, bedWidth: width, bedHeight: height,
      originCorner: editor.project?.designCorner ?? lassard.originCorner };
  },
};
