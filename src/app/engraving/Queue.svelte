<script lang="ts">
  import Dialog from '$lib/ui/Dialog.svelte';
  import { account } from './account.svelte';
  import { api, type Job } from './api';
  import MachineStatus from './MachineStatus.svelte';

  let { open = $bindable(false) } = $props();
  let jobs = $state<Job[]>([]);
  let error = $state('');
  const statuses: Record<string, string> = {
    draft: 'Черновик',
    preparing: 'Подготовка',
    queued: 'В очереди',
    ready: 'Готово',
    running: 'Выполняется',
    completed: 'Завершено',
    cancelled: 'Отменено',
    paused: 'Пауза',
    failed: 'Ошибка',
    unknown: 'Требует проверки',
  };
  async function refresh() {
    try {
      jobs = await api<Job[]>('/jobs');
    } catch (e) {
      error = (e as Error).message;
    }
  }
  $effect(() => {
    void account.revision;
    if (open) void refresh();
  });
  async function cancel(id: string) {
    try {
      await api(`/jobs/${id}/cancel`, 'POST');
      await refresh();
    } catch (e) {
      error = (e as Error).message;
    }
  }
  async function duplicate(id: string) {
    try {
      await api(`/jobs/${id}/duplicate`, 'POST');
      await refresh();
    } catch (e) {
      error = (e as Error).message;
    }
  }
</script>

<Dialog title="Очередь печати" bind:open width={760}>
  <MachineStatus />
  {#if error}<p role="alert">{error}</p>{/if}
  {#each jobs as job (job.id)}
    <article>
      <img src={`/api/jobs/${job.id}/preview`} alt="" loading="lazy" />
      <div>
        <strong>{job.name}</strong><br />{job.author} · {job.width} × {job.height} мм<br />
        <small>{job.preset} · {new Date(job.created).toLocaleString()}</small><br /><small class="mono"
          >{job.id}</small
        >
      </div>
      <span title={job.detail ?? ''}>{statuses[job.state]}</span>
      {#if ['queued', 'ready'].includes(job.state) && job.owner_id === account.user?.id}
        <button class="btn ghost small" onclick={() => cancel(job.id)}>Отменить</button>
      {:else if ['completed', 'failed', 'cancelled', 'unknown'].includes(job.state)}
        <button class="btn ghost small" onclick={() => duplicate(job.id)}>В очередь повторно</button>
      {/if}
    </article>
  {:else}<p class="muted">В очереди пока пусто</p>{/each}
</Dialog>

<style>
  article {
    display: grid;
    grid-template-columns: 70px 1fr auto auto;
    gap: 12px;
    align-items: center;
    padding: 10px 0;
    border-bottom: 1px solid var(--ol-border);
  }
  img {
    width: 70px;
    height: 48px;
    object-fit: contain;
  }
</style>
