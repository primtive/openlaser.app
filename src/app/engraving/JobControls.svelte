<script lang="ts">
  import Dialog from '$lib/ui/Dialog.svelte';
  import ListOrdered from '@lucide/svelte/icons/list-ordered';
  import Printer from '@lucide/svelte/icons/printer';
  import { toast } from '$lib/ui/toasts.svelte';
  import { t, tr } from '$lib/i18n';
  import { editor } from '../state/editor.svelte';
  import { preview } from '../state/preview.svelte';
  import { session } from '../state/session.svelte';
  import { account } from './account.svelte';
  import { api, upload, type Job } from './api';
  import { cardDimensions } from './card';
  import MachineStatus from './MachineStatus.svelte';
  import Queue from './Queue.svelte';

  let queue = $state(false);
  let review = $state(false);
  let busy = $state(false);
  let error = $state('');
  let url = $state('');
  let focusId = $state<string>();
  let retry: { project: typeof editor.project; id: string } | null = null;
  const card = $derived(cardDimensions(editor.project));
  $effect(() => {
    if (!review || !preview.result) {
      url = '';
      return;
    }
    const next = URL.createObjectURL(preview.result.png);
    url = next;
    return () => URL.revokeObjectURL(next);
  });

  async function prepare() {
    error = '';
    editor.view = 'preview';
    const result = await preview.ensure();
    if (result?.operations.length) review = true;
    else
      error =
        preview.error ||
        tr('Add artwork to a layer with output enabled.', 'Добавьте макет на слой с включённым выводом.');
  }

  async function submit() {
    const project = editor.project;
    if (busy || !project) return;
    busy = true;
    error = '';
    try {
      const result = await preview.ensure();
      if (!result?.operations.length || editor.project !== project)
        throw new Error(
          tr('The design changed. Review it again.', 'Макет изменился. Откройте предпросмотр снова.'),
        );
      const id = retry?.project === project ? retry.id : crypto.randomUUID().replaceAll('-', '');
      retry = { project, id };
      const settings = cardDimensions(project);
      const preview_id = await upload(result.png);
      const job = await api<Job>('/jobs', 'POST', {
        id,
        project_id: session.cloud?.id,
        name: project.name,
        width: settings.width,
        height: settings.height,
        dpi: settings.dpi,
        preset: settings.preset,
        preview_id,
        operations: result.operations,
        warnings: result.warnings,
        settings: { card: settings, layers: project.layers, job: project.jobSettings },
      });
      retry = null;
      review = false;
      focusId = job.id;
      queue = true;
      toast.success(tr('Job added to the queue', 'Задание добавлено в очередь'));
    } catch (e) {
      error = (e as Error).message;
    } finally {
      busy = false;
    }
  }
</script>

<section class="controls">
  <div class="identity"><MachineStatus /><span title={account.user?.email}>{account.user?.name}</span></div>
  <div class="actions">
    <button class="btn" onclick={() => (queue = true)}
      ><ListOrdered size={16} />{tr('Queue', 'Очередь')}</button
    >
    <button class="btn signal" disabled={busy || preview.compiling} onclick={prepare}
      ><Printer size={17} />{tr('Review & queue', 'Подготовить печать')}</button
    >
  </div>
  {#if error && !review}<p role="alert">{t(error)}</p>{/if}
</section>
<Dialog title={tr('Review print job', 'Проверка задания')} bind:open={review} width={520} dismissible={!busy}>
  {#if url}<div class="reference">
      <img src={url} alt={tr('Preview of the queued artwork', 'Предпросмотр задания')} />
    </div>{/if}
  <div class="summary">
    <strong>{editor.project?.name}</strong><span class="mono"
      >{card.width} × {card.height} {tr('mm', 'мм')}</span
    >
  </div>
  <p class="muted">
    {tr(
      'The job waits in the queue for the operator at the laser.',
      'Задание ждёт в очереди, пока оператор у гравера не запустит его.',
    )}
  </p>
  {#each preview.result?.warnings ?? [] as warning (warning)}<p class="muted">{t(warning)}</p>{/each}
  {#if error}<p role="alert">{t(error)}</p>{/if}
  {#snippet footer()}
    <button class="btn ghost" disabled={busy} onclick={() => (review = false)}>{tr('Back', 'Назад')}</button>
    <button class="btn signal" disabled={busy} onclick={submit}
      >{busy ? tr('Adding…', 'Добавляем…') : tr('Add to queue', 'В очередь')}</button
    >
  {/snippet}
</Dialog>
<Queue bind:open={queue} {focusId} />

<style>
  .controls {
    padding: 12px 14px;
    border-top: 1px solid var(--ol-border);
    display: grid;
    gap: 9px;
  }
  .identity,
  .summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .identity {
    font-size: var(--ol-fs-sm);
    color: var(--ol-text-muted);
  }
  .identity span {
    text-overflow: ellipsis;
    white-space: nowrap;
    overflow: hidden;
  }
  .actions {
    display: grid;
    grid-template-columns: 1fr 1.6fr;
    gap: 8px;
  }
  .reference {
    position: relative;
    display: grid;
    place-items: center;
    height: 190px;
    background: var(--ol-bg);
    border: 1px solid var(--ol-border);
    border-radius: var(--ol-radius-md);
    margin: 5px 0 14px;
  }
  .reference img {
    position: absolute;
    inset: 6%;
    height: 88%;
    width: 88%;
    object-fit: contain;
  }
  p {
    margin-top: 6px;
  }
  [role='alert'] {
    color: var(--ol-stop);
  }
</style>
