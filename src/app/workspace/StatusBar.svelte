<script lang="ts">
  import { t as T, tr } from '$lib/i18n';
  import { editor } from '../state/editor.svelte';
  import { canvas } from '../state/canvas.svelte';

  const objects = $derived(editor.project?.objects.length ?? 0);
</script>

<div class="status" data-testid="status-bar">
  {#if editor.project}
    <span
      >{tr(
        `${objects} ${objects === 1 ? 'object' : 'objects'}`,
        `Объектов: ${objects}`,
      )}{#if editor.selection.size}
        · {editor.selection.size} {T('selected')}{/if}</span
    >
  {/if}
  {#if canvas.cursor}
    <span class="mono"
      >{T('Cursor')} {canvas.cursor.x.toFixed(1)}, {canvas.cursor.y.toFixed(1)} {T('mm')}</span
    >
  {/if}
  <span class="spacer"></span>
</div>

<style>
  .status {
    height: var(--ol-statusbar-h);
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 0 16px;
    font-size: var(--ol-fs-sm);
    color: var(--ol-text-muted);
    white-space: nowrap;
  }

  .spacer {
    flex-grow: 1;
  }
</style>
