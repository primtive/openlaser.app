<script lang="ts">
  import Logo from '$lib/ui/Logo.svelte';
  import Dialog from '$lib/ui/Dialog.svelte';
  import * as actions from '../actions';
  import { account } from './account.svelte';
  import { api, type CloudProject, type Version } from './api';
  import Queue from './Queue.svelte';
  import MachineStatus from './MachineStatus.svelte';

  let scope = $state<'all' | 'mine'>('all');
  let search = $state('');
  let projects = $state<CloudProject[]>([]);
  let error = $state('');
  let queue = $state(false);
  let historyOpen = $state(false);
  let selected = $state<CloudProject | null>(null);
  let versions = $state<Version[]>([]);

  async function refresh(params = new URLSearchParams({ scope, q: search })) {
    const rows = await api<CloudProject[]>(`/projects?${params}`);
    if (params.get('scope') === scope && params.get('q') === search) projects = rows;
  }

  $effect(() => {
    const params = new URLSearchParams({ scope, q: search });
    const id = setTimeout(() => void run(() => refresh(params)), 120);
    return () => clearTimeout(id);
  });

  import { session } from '../state/session.svelte';

  async function run(action: () => Promise<unknown>) {
    error = '';
    try {
      await action();
    } catch (e) {
      error = (e as Error).message;
    }
  }

  async function duplicate(id: string) {
    const row = await api<CloudProject>(`/projects/${id}/duplicate`, 'POST');
    await session.openCloud(row);
  }

  async function history(row: CloudProject) {
    versions = await api<Version[]>(`/projects/${row.id}/versions`);
    selected = row;
    historyOpen = true;
  }

  async function restore(row: CloudProject, version: Version) {
    const restored = await api<CloudProject>(`/projects/${row.id}/restore`, 'POST', {
      version: version.revision,
      revision: row.revision,
    });
    historyOpen = false;
    await session.openCloud(restored);
  }
</script>

<header>
  <Logo size={28} /><strong>InnoEngrave</strong>
  <div class="spacer"></div>
  <MachineStatus />
  <button class="btn ghost" onclick={() => (queue = true)}>Очередь</button>
  <span>{account.user?.name}</span>
  <button class="btn ghost" onclick={() => run(() => account.logout())}>Выйти</button>
</header>
<main data-testid="project-library">
  <div class="toolbar">
    <h1>Проекты</h1>
    <button class="btn primary" data-testid="new-project" onclick={() => actions.newProject()}
      >Новый проект</button
    >
    <button class="btn" onclick={() => actions.openFile()}>Открыть .olaser</button>
  </div>
  <div class="toolbar">
    <div class="segmented">
      <button aria-pressed={scope === 'all'} onclick={() => (scope = 'all')}>Все проекты</button>
      <button aria-pressed={scope === 'mine'} onclick={() => (scope = 'mine')}>Мои проекты</button>
    </div>
    <input aria-label="Поиск проектов" bind:value={search} placeholder="Поиск по названию или автору" />
  </div>
  {#if error}<p role="alert">{error}</p>{/if}
  <div class="projects">
    {#each projects as row (row.id)}
      <article>
        <button class="thumbnail" aria-label={row.name} onclick={() => run(() => session.openCloud(row))}>
          {#if row.thumbnail_id}<img src={`/api/assets/${row.thumbnail_id}/thumbnail`} alt="" />{/if}
          <strong>{row.name}</strong>
        </button>
        <p>{row.author} · {row.width} × {row.height} мм</p>
        <small>{new Date(row.modified).toLocaleString()}</small>
        <div>
          <button class="btn ghost small" onclick={() => run(() => duplicate(row.id))}>Копия</button>
          <button class="btn ghost small" onclick={() => run(() => history(row))}>Версии</button>
          {#if row.owner_id === account.user?.id}
            <button
              class="btn ghost small"
              onclick={() =>
                run(async () => {
                  if (!window.confirm(`Удалить «${row.name}»?`)) return;
                  await api(`/projects/${row.id}`, 'DELETE');
                  await refresh();
                })}>Удалить</button
            >
          {/if}
        </div>
      </article>
    {:else}<p class="muted">Проекты не найдены</p>{/each}
  </div>
</main>

<Queue bind:open={queue} />
<Dialog title="История проекта" bind:open={historyOpen} width={560}>
  {#each versions as version (version.revision)}
    <p>
      {version.name} · №{version.revision} · {new Date(version.created).toLocaleString()}
      {#if selected?.owner_id === account.user?.id && selected}
        <button class="btn small" onclick={() => run(() => restore(selected!, version))}>Восстановить</button>
      {/if}
    </p>
  {/each}
</Dialog>

<style>
  header {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 10px 16px;
    border-bottom: 1px solid var(--ol-border);
    background: var(--ol-surface);
  }
  .spacer {
    flex: 1;
  }
  main {
    max-width: 1120px;
    margin: auto;
    padding: 28px;
  }
  .toolbar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
    margin: 0 0 20px;
  }
  h1 {
    margin: 0 auto 0 0;
  }
  input {
    min-width: 250px;
    padding: 7px;
  }
  .projects {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 14px;
  }
  article {
    background: var(--ol-surface);
    border: 1px solid var(--ol-border);
    border-radius: 8px;
    padding: 12px;
  }
  article p {
    margin: 6px 0;
  }
  .thumbnail {
    display: grid;
    gap: 8px;
    width: 100%;
    text-align: left;
  }
  img {
    height: 100px;
    width: 100%;
    object-fit: contain;
    background: #16181b;
  }
  small {
    color: var(--ol-text-muted);
  }
</style>
