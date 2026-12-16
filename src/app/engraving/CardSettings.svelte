<script lang="ts">
  import CreditCard from '@lucide/svelte/icons/credit-card';
  import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import NumberField from '$lib/ui/NumberField.svelte';
  import Toggle from '$lib/ui/Toggle.svelte';
  import { tr } from '$lib/i18n';
  import { DEFAULT_IMAGE_SETTINGS } from 'libopenlaser/cam';
  import { editor } from '../state/editor.svelte';
  import { cardDimensions, defaultCard } from './card';

  const sizes = [
    { labels: ['Landscape', 'Горизонтальная'], width: 86, height: 54 },
    { labels: ['Portrait', 'Вертикальная'], width: 54, height: 86 },
    { labels: ['Full field', 'Всё поле'], width: 175, height: 175 },
  ] as const;
  let custom = $state(false);
  const card = $derived(cardDimensions(editor.project));
  const size = $derived(sizes.findIndex((s) => s.width === card.width && s.height === card.height));
  function patch(change: Partial<typeof card>) {
    editor.commit((project) => ({ ...project, card: { ...card, ...change } }));
  }
  function reset() {
    editor.commit((project) => ({
      ...project,
      card: { ...card, frequency: defaultCard.frequency },
      layers: project.layers.map((layer) => ({
        ...layer,
        speed: 12000,
        power: 30,
        minPower: 0,
        passes: 1,
        ...(layer.mode === 'image'
          ? { image: { ...DEFAULT_IMAGE_SETTINGS, ...layer.image, algorithm: 'jarvis' } }
          : {}),
      })),
    }));
  }
</script>

<section>
  <div class="head">
    <CreditCard size={17} />
    <h2>{tr('Card setup', 'Настройка карточки')}</h2>
    <span>{tr('Cards', 'Карточки')}</span>
  </div>
  <label class="field">
    {tr('Card size', 'Размер карточки')}
    <div class="select-wrap">
      <select
        class="input ol-select"
        value={custom ? '-1' : String(size)}
        onchange={(e) => {
          const next = sizes[Number(e.currentTarget.value)];
          custom = !next;
          if (next) patch({ width: next.width, height: next.height });
        }}
      >
        {#each sizes as entry, i (entry.width)}
          <option value={String(i)}
            >{tr(entry.labels[0], entry.labels[1])} · {entry.width} × {entry.height}</option
          >
        {/each}
        <option value="-1">{tr('Custom size', 'Свой размер')}</option>
      </select>
      <ChevronDown size={15} />
    </div>
  </label>
  {#if custom || size === -1}
    <div class="fields">
      <NumberField
        label={tr('Width', 'Ширина')}
        unit={tr('mm', 'мм')}
        min={1}
        max={175}
        value={card.width}
        onchange={(width) => patch({ width })}
      />
      <NumberField
        label={tr('Height', 'Высота')}
        unit={tr('mm', 'мм')}
        min={1}
        max={175}
        value={card.height}
        onchange={(height) => patch({ height })}
      />
    </div>
  {/if}
  <details>
    <summary>{tr('Engraving settings', 'Настройки гравировки')}</summary>
    <div class="advanced">
      <NumberField
        label={tr('Frequency', 'Частота')}
        unit={tr('kHz', 'кГц')}
        min={1}
        max={1000}
        value={card.frequency}
        onchange={(frequency) => patch({ frequency })}
      />
      <Toggle
        label={tr('Optimize paths within layers', 'Оптимизировать пути внутри слоя')}
        checked={editor.project?.jobSettings.optimizeOrder ?? true}
        onchange={(optimizeOrder) =>
          editor.commit((project) => ({
            ...project,
            jobSettings: { ...project.jobSettings, optimizeOrder },
          }))}
      />
      <button class="btn ghost small" onclick={reset}
        ><RotateCcw size={14} />{tr('Restore card settings', 'Вернуть настройки карточек')}</button
      >
    </div>
  </details>
</section>

<style>
  section {
    padding: 14px 14px 12px;
    display: grid;
    gap: 10px;
    border-bottom: 1px solid var(--ol-border);
  }
  .head {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--ol-text-2);
  }
  h2 {
    font-size: var(--ol-fs-md);
    font-weight: 600;
    color: var(--ol-text);
    margin-right: auto;
  }
  .head span {
    padding: 2px 7px;
    border: 1px solid var(--ol-border);
    border-radius: var(--ol-radius-sm);
    color: var(--ol-text-muted);
    font-size: var(--ol-fs-xs);
  }
  .fields {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  summary {
    cursor: pointer;
    color: var(--ol-text-muted);
    font-size: var(--ol-fs-sm);
  }
  .advanced {
    display: grid;
    gap: 8px;
    margin-top: 9px;
  }
  .advanced button {
    justify-self: start;
  }
</style>
