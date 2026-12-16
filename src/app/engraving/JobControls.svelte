<script lang="ts">
  import Dialog from '$lib/ui/Dialog.svelte';
  import { toast } from '$lib/ui/toasts.svelte';
  import { editor } from '../state/editor.svelte';
  import { preview } from '../state/preview.svelte';
  import { session } from '../state/session.svelte';
  import { account } from './account.svelte';
  import { api, upload, type Job } from './api';
  import { cardDimensions } from './card';
  import MachineStatus from './MachineStatus.svelte';
  import Queue from './Queue.svelte';

  let queue = $state(false);
  let confirm = $state(false);
  let busy = $state(false);
  let error = $state('');
  let mayRetry: { project: typeof editor.project; id: string } | null = null;
  const card = $derived(cardDimensions(editor.project));

  async function prepare() {
    error = '';
    editor.view = 'preview';
    const result = await preview.ensure();
    if (result?.operations.length) confirm = true;
    else error = preview.error || 'Добавьте объекты на слой с включённым выводом.';
  }

  async function submit() {
    const project = editor.project;
    if (busy || !project) return;
    busy = true;
    error = '';
    try {
      const result = await preview.ensure();
      if (!result?.operations.length || editor.project !== project) throw new Error('Макет изменился. Откройте предпросмотр снова.');
      const id = mayRetry?.project === project ? mayRetry.id : crypto.randomUUID().replaceAll('-', '');
      mayRetry = { project, id };
      const saved = session.cloud;
      const preview_id = await upload(result.png);
      await api<Job>('/jobs', 'POST', {
        id, project_id: saved?.id, name: project.name,
        width: card.width, height: card.height, dpi: card.dpi, preset: card.preset,
        preview_id, operations: result.operations, warnings: result.warnings,
        settings: { card, layers: project.layers, job: project.jobSettings },
      });
      confirm = false;
      queue = true;
      mayRetry = null;
      toast.success('Задание добавлено в очередь');
    } catch (e) { error = (e as Error).message; }
    finally { busy = false; }
  }
</script>
<section>
  <div class="identity">
    <MachineStatus />
    <span title={account.user?.email}>{account.user?.name}</span>
  </div>
  <div class="actions">
    <button class="btn" onclick={() => queue = true}>Очередь</button>
    <button class="btn primary" disabled={busy || preview.compiling} onclick={prepare}>Печать</button>
  </div>
  {#if error && !confirm}<p role="alert">{error}</p>{/if}
</section>
<Dialog title="Добавить задание в очередь" bind:open={confirm} width={460}>
  <p>{editor.project?.name} · {card.width} × {card.height} мм · {card.preset}</p>
  {#each preview.result?.warnings ?? [] as warning (warning)}<p>{warning}</p>{/each}
  {#if error}<p role="alert">{error}</p>{/if}
  <button class="btn primary" disabled={busy} onclick={submit}>{busy ? 'Отправляем…' : 'В очередь'}</button>
</Dialog>
<Queue bind:open={queue} />
<style>
  section { padding:12px; border-top:1px solid var(--ol-border); display:grid; gap:8px; }
  .identity,.actions { display:flex; align-items:center; justify-content:space-between; gap:8px; }
  .identity { font-size:var(--ol-fs-sm); }
  p { margin:4px 0 12px; }
</style>
