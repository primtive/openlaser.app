<script lang="ts">
  import { preview } from '../state/preview.svelte';
  import { editor } from '../state/editor.svelte';
  import { cardDimensions } from './card';

  const card = $derived(cardDimensions(editor.project));
  let { mode }: { mode: 'preview' | 'raster' | 'machine' } = $props();
  let url = $state('');
  let zoom = $state(1);

  $effect(() => {
    void editor.project;
    const timer = setTimeout(() => void preview.ensure(), 150);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    const result = preview.result;
    if (!result) { url = ''; return; }
    const next = URL.createObjectURL(result.png);
    url = next;
    return () => URL.revokeObjectURL(next);
  });
</script>
<main>
  {#if preview.compiling}<p role="status">Подготовка предпросмотра…</p>{/if}
  {#if preview.error}<p role="alert">{preview.error}</p>{/if}
  {#if url}
    {#if mode === 'machine'}
      <div class="field">
        <span>Lassard F254 · 175 × 175 мм</span>
        <img src={url} alt="Карточка по центру рабочего поля" style:width={`${card.width / 1.75}%`} style:height={`${card.height / 1.75}%`} />
      </div>
    {:else if mode === 'raster'}
      <div class="zoom">
        <label>Масштаб <select bind:value={zoom}><option value={1}>100%</option><option value={2}>200%</option><option value={4}>400%</option></select></label>
        <span>{Math.round(card.width * card.dpi / 25.4)} × {Math.round(card.height * card.dpi / 25.4)} px</span>
      </div>
      <img class="pixel" src={url} alt="Попиксельный растр задания" width={Math.round(card.width * card.dpi / 25.4) * zoom} />
    {:else}
      <img class="preview" src={url} alt="Имитация гравировки на карточке" />
    {/if}
    {#each preview.result?.warnings ?? [] as warning (warning)}<p>{warning}</p>{/each}
  {/if}
</main>
<style>
  main { flex:1; min-height:0; overflow:auto; padding:24px; }
  .field { position:relative; width:min(100%,60vh); aspect-ratio:1; border:1px solid var(--ol-border); margin:auto; display:grid; place-items:center; background:var(--ol-surface); }
  .field span { position:absolute; inset:8px auto auto 8px; }
  .preview { display:block; width:min(100%,800px); max-height:70vh; object-fit:contain; margin:auto; }
  .pixel { image-rendering:pixelated; max-width:none; display:block; }
  .zoom { display:flex; gap:12px; margin-bottom:8px; }
</style>
