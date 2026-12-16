<script lang="ts">
  import { editor } from '../state/editor.svelte';
  import { api, type Preset } from './api';
  import { account } from './account.svelte';
  import { cardDimensions, defaultCard } from './card';
  import { DEFAULT_IMAGE_SETTINGS } from 'libopenlaser/cam';

  const sizes = [{ label: 'Card Landscape', width: 86, height: 54 },
    { label: 'Card Portrait', width: 54, height: 86 }, { label: 'Full Field', width: 175, height: 175 }];
  let presets = $state<Preset[]>([]);
  let presetId = $state('default');
  let presetName = $state('');
  let error = $state('');
  let open = $state(false);
  const card = $derived(cardDimensions(editor.project));
  const active = $derived(presets.find((p) => p.id === presetId));
  const calibration = $derived(card.calibration ?? defaultCard.calibration);
  const size = $derived(sizes.findIndex(s => s.width === card.width && s.height === card.height));

  async function load() { presets = await api<Preset[]>('/presets'); }

  $effect(() => { if (open) void run(load); });

  function patch(change: Partial<typeof card>, allImages = false) {
    editor.commit(project => ({
      ...project,
      card: { ...card, ...change },
      layers: allImages ? project.layers.map(l => l.mode !== 'image' ? l : {
        ...l, image: { ...DEFAULT_IMAGE_SETTINGS, ...l.image, dpi: change.dpi ?? card.dpi },
      }) : project.layers,
    }));
  }

  function number(event: Event, min: number, max: number, apply: (n: number) => void) {
    const input = event.currentTarget as HTMLInputElement;
    if (Number.isFinite(input.valueAsNumber)) apply(Math.max(min, Math.min(max, input.valueAsNumber)));
  }

  function apply(preset: Preset) {
    const { speed, power, passes, algorithm, ...dimensions } = preset.settings;
    editor.commit(project => ({
      ...project,
      card: { ...card, ...dimensions, preset: preset.name },
      layers: project.layers.map(layer => ({
        ...layer, speed: speed === undefined ? layer.speed : speed * 60,
        power: power ?? layer.power, passes: passes ?? layer.passes,
        ...(layer.mode === 'image' ? { image: { ...DEFAULT_IMAGE_SETTINGS, ...layer.image,
          dpi: dimensions.dpi ?? card.dpi, algorithm: algorithm ?? layer.image?.algorithm ?? 'jarvis' } } : {}),
      })),
    }));
  }

  async function save(overwrite = false) {
    const layer = editor.activeLayer;
    const settings = { ...card, ...(layer ? { speed: layer.speed / 60, power: layer.power,
      passes: layer.passes, algorithm: layer.image?.algorithm } : {}) };
    const result = await api<Preset>(overwrite ? `/presets/${presetId}` : '/presets',
      overwrite ? 'PATCH' : 'POST', { name: presetName.trim() || active?.name, settings });
    presetName = '';
    await load();
    presetId = result.id;
    patch({ preset: result.name });
  }

  async function run(fn: () => Promise<unknown>) {
    error = '';
    try { await fn(); } catch (e) { error = (e as Error).message; }
  }
</script>

<section>
  <label>Размер карточки
    <select value={String(size)} onchange={(event) => {
      const next = sizes[Number(event.currentTarget.value)];
      if (next) patch({ width: next.width, height: next.height });
      else patch({ width: Math.min(175, card.width + .1) });
    }}>
      {#each sizes as entry, i (entry.label)}<option value={String(i)}>{entry.label} · {entry.width} × {entry.height}</option>{/each}
      <option value="-1">Custom</option>
    </select>
  </label>
  {#if size === -1}
    <div class="fields">
      <label>Ширина, мм <input type="number" min="1" max="175" step=".1" value={card.width} onchange={e => number(e, 1, 175, width => patch({ width }))} /></label>
      <label>Высота, мм <input type="number" min="1" max="175" step=".1" value={card.height} onchange={e => number(e, 1, 175, height => patch({ height }))} /></label>
    </div>
  {/if}
  <button type="button" class="btn ghost small" aria-expanded={open} onclick={() => open = !open}>Настройки и пресеты · {card.preset}</button>
  {#if open}
    <div class="fields">
      <label>DPI <input type="number" value={card.dpi} min="72" max="600" onchange={e => number(e, 72, 600, dpi => patch({ dpi: Math.round(dpi) }, true))} /></label>
      <label>Частота, кГц <input type="number" value={card.frequency} min="1" max="1000" onchange={e => number(e, 1, 1000, frequency => patch({ frequency }))} /></label>
    </div>
    <label><input type="checkbox" checked={editor.project?.jobSettings.optimizeOrder} onchange={e => {
      const optimizeOrder = e.currentTarget.checked;
      editor.commit(p => ({ ...p, jobSettings: { ...p.jobSettings, optimizeOrder } }));
    }} /> Оптимизировать последовательность в слое</label>
    <label>Общие пресеты
      <select bind:value={presetId}>
        {#each presets as preset (preset.id)}<option value={preset.id}>{preset.name}</option>{/each}
      </select>
    </label>
    <div class="buttons">
      <button class="btn small" disabled={!active} onclick={() => active && apply(active)}>Применить</button>
      <button class="btn small" onclick={() => {
        const original = presets.find(p => p.id === 'default');
        if (original) { presetId = original.id; apply(original); }
      }}>Сбросить</button>
    </div>
    <label>Название пресета <input bind:value={presetName} maxlength="120" /></label>
    <div class="buttons">
      <button class="btn small" disabled={!presetName.trim()} onclick={() => run(() => save())}>Сохранить копию</button>
      {#if active?.owner_id && active.owner_id === account.user?.id}
        <button class="btn small" onclick={() => run(() => save(true))}>Обновить</button>
        <button class="btn ghost small" onclick={() => run(async () => {
          await api(`/presets/${presetId}`, 'DELETE');
          presetId = 'default';
          await load();
        })}>Удалить</button>
      {/if}
    </div>
    <details>
      <summary>Lassard F254 · параметры профиля</summary>
      {#each ['swapXY', 'flipX', 'flipY'] as axis (axis)}
        <label><input type="checkbox" checked={calibration[axis as 'swapXY' | 'flipX' | 'flipY']} onchange={e =>
          patch({ calibration: { ...calibration, [axis]: e.currentTarget.checked } })} /> {axis}</label>
      {/each}
      {#each ['scale', 'bulge', 'trapezoid'] as param (param)}
        <div class="fields">
          {#each [0, 1] as index (index)}
            <label>{param} {index === 0 ? 'X' : 'Y'}
              <input type="number" step=".001" value={calibration[param as 'scale' | 'bulge' | 'trapezoid'][index]}
                onchange={e => number(e, -2, 2, value => {
                  const key = param as 'scale' | 'bulge' | 'trapezoid';
                  const values: [number, number] = [...calibration[key]];
                  values[index] = value;
                  patch({ calibration: { ...calibration, [key]: values } });
                })} />
            </label>
          {/each}
        </div>
      {/each}
    </details>
    {#if error}<p role="alert">{error}</p>{/if}
  {/if}
</section>
<style>
  section { display:grid; gap:8px; padding:12px; border-bottom:1px solid var(--ol-border); }
  label { display:grid; gap:4px; min-width:0; }
  label:has(input[type=checkbox]) { display:flex; gap:8px; }
  input,select { width:100%; padding:5px; }
  input[type=checkbox] { width:auto; }
  .fields { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
  .buttons { display:flex; gap:6px; flex-wrap:wrap; }
</style>
