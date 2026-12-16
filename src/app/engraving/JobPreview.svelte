<script lang="ts">
  import Eye from '@lucide/svelte/icons/eye';
  import Info from '@lucide/svelte/icons/info';
  import { t, tr } from '$lib/i18n';
  import { preview } from '../state/preview.svelte';
  import { editor } from '../state/editor.svelte';
  import { cardDimensions } from './card';

  const card = $derived(cardDimensions(editor.project));
  let url = $state('');
  $effect(() => {
    void editor.project;
    const timer = setTimeout(() => void preview.ensure(), 150);
    return () => clearTimeout(timer);
  });
  $effect(() => {
    if (!preview.result) {
      url = '';
      return;
    }
    const next = URL.createObjectURL(preview.result.png);
    url = next;
    return () => URL.revokeObjectURL(next);
  });
</script>

<section class="preview">
  <header>
    <Eye size={16} /><strong>{tr('Engraving preview', 'Предпросмотр гравировки')}</strong>
    <span class="mono">{card.width} × {card.height} {tr('mm', 'мм')}</span>
  </header>
  <div class="stage" aria-busy={preview.compiling}>
    {#if url && preview.result?.operations.length}
      <img src={url} alt={tr('Engraving preview on the card', 'Имитация гравировки на карточке')} />
    {:else if preview.error}
      <p role="alert">{t(preview.error)}</p>
    {:else}
      <p role="status">
        {preview.compiling || !preview.result
          ? tr('Preparing preview…', 'Готовим предпросмотр…')
          : tr(
              'Turn on output for a layer to see its engraving.',
              'Включите вывод слоя, чтобы увидеть гравировку.',
            )}
      </p>
    {/if}
  </div>
  {#if preview.result?.warnings.length}
    <ul>
      {#each preview.result.warnings as warning (warning)}<li><Info size={14} />{t(warning)}</li>{/each}
    </ul>
  {/if}
</section>

<style>
  .preview {
    min-height: 0;
    flex: 1;
    display: flex;
    flex-direction: column;
  }
  header {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 14px;
    border-bottom: 1px solid var(--ol-border);
    background: var(--ol-surface);
    color: var(--ol-text-2);
  }
  header span {
    margin-left: auto;
    color: var(--ol-text-muted);
  }
  .stage {
    display: grid;
    place-items: center;
    flex: 1;
    min-height: 0;
    padding: 28px;
    overflow: hidden;
    color: var(--ol-text-muted);
    background: radial-gradient(var(--ol-border) 1px, transparent 1px) 0 0 / 17px 17px;
  }
  img {
    max-width: 100%;
    max-height: 100%;
    min-height: 0;
    object-fit: contain;
    border-radius: 8px;
    border: 1px solid #ffffff24;
    box-shadow: 0 14px 40px #0005;
  }
  ul {
    list-style: none;
    overflow: auto;
    max-height: 130px;
    margin: 0;
    padding: 8px 14px;
    border-top: 1px solid var(--ol-border);
    color: var(--ol-text-muted);
  }
  li {
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 3px 0;
  }
</style>
