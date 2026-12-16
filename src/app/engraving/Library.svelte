<script lang="ts">
  import Logo from '$lib/ui/Logo.svelte';
  import Copy from '@lucide/svelte/icons/copy';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import FolderOpen from '@lucide/svelte/icons/folder-open';
  import Plus from '@lucide/svelte/icons/plus';
  import Search from '@lucide/svelte/icons/search';
  import ListOrdered from '@lucide/svelte/icons/list-ordered';
  import LogOut from '@lucide/svelte/icons/log-out';
  import Settings from '@lucide/svelte/icons/settings';
  import LayoutGrid from '@lucide/svelte/icons/layout-grid';
  import { date, t, tr } from '$lib/i18n';
  import { confirm } from '$lib/ui/confirm.svelte';
  import * as actions from '../actions';
  import { session } from '../state/session.svelte';
  import { ui } from '../state/ui.svelte';
  import { account } from './account.svelte';
  import { api, type CloudProject } from './api';
  import Queue from './Queue.svelte';
  import MachineStatus from './MachineStatus.svelte';
  import ProjectArtwork from './ProjectArtwork.svelte';

  let scope = $state<'all' | 'mine'>('all');
  let search = $state('');
  let projects = $state.raw<CloudProject[]>([]);
  let loaded = $state(false);
  let error = $state('');
  let queue = $state(false);
  let active = $state('');

  async function refresh(params = new URLSearchParams({ scope, q: search })) {
    const rows = await api<CloudProject[]>(`/projects?${params}`);
    if (params.get('scope') === scope && params.get('q') === search) {
      projects = rows;
      loaded = true;
      error = '';
    }
  }
  $effect(() => {
    const params = new URLSearchParams({ scope, q: search });
    const id = setTimeout(() => void refresh(params).catch((e) => (error = (e as Error).message)), 120);
    return () => clearTimeout(id);
  });

  async function run(key: string, action: () => Promise<unknown>) {
    if (active) return;
    active = key;
    error = '';
    try {
      await action();
    } catch (e) {
      error = (e as Error).message;
    } finally {
      active = '';
    }
  }

  async function remove(row: CloudProject) {
    if (
      !(await confirm({
        title: tr('Delete project?', 'Удалить проект?'),
        message: tr(
          `“${row.name}” will be removed from the library.`,
          `«${row.name}» исчезнет из библиотеки.`,
        ),
        confirmLabel: tr('Delete', 'Удалить'),
        tone: 'danger',
      }))
    )
      return;
    await api(`/projects/${row.id}`, 'DELETE');
    await refresh();
  }
</script>

<div class="library">
  <header>
    <div class="brand"><Logo size={27} wordmark={false} /><strong>InnoEngrave</strong></div>
    <div class="account">
      <MachineStatus />
      <button type="button" class="btn ghost queue" onclick={() => (queue = true)}>
        <ListOrdered size={16} />{tr('Print queue', 'Очередь печати')}
      </button>
      <span class="person" title={account.user?.email}>{account.user?.name}</span>
      <button
        type="button"
        class="icon-btn"
        aria-label={tr('Preferences', 'Настройки')}
        title={tr('Preferences', 'Настройки')}
        onclick={() => (ui.preferencesOpen = true)}><Settings size={17} /></button
      >
      <button
        type="button"
        class="icon-btn"
        aria-label={tr('Sign out', 'Выйти')}
        title={tr('Sign out', 'Выйти')}
        onclick={() => run('logout', () => account.logout())}><LogOut size={17} /></button
      >
    </div>
  </header>
  <main data-testid="project-library">
    <div class="heading">
      <div>
        <h1>{tr('Projects', 'Проекты')}</h1>
        <p class="muted">
          {tr(
            'Open a design or start a new engraving card.',
            'Откройте макет или создайте карточку для гравировки.',
          )}
        </p>
      </div>
      <div class="actions">
        <button class="btn" onclick={() => actions.openFile()}
          ><FolderOpen size={17} />{tr('Open .olaser', 'Открыть .olaser')}</button
        >
        <button class="btn signal" data-testid="new-project" onclick={() => actions.newProject()}
          ><Plus size={18} />{tr('New project', 'Новый проект')}</button
        >
      </div>
    </div>
    <div class="filters">
      <div class="segmented" role="group" aria-label={tr('Project filters', 'Фильтры проектов')}>
        <button aria-pressed={scope === 'all'} onclick={() => (scope = 'all')}
          >{tr('All projects', 'Все проекты')}</button
        >
        <button aria-pressed={scope === 'mine'} onclick={() => (scope = 'mine')}
          >{tr('My projects', 'Мои проекты')}</button
        >
      </div>
      <label class="search">
        <Search size={16} />
        <input
          class="input"
          type="search"
          aria-label={tr('Search projects', 'Поиск проектов')}
          bind:value={search}
          placeholder={tr('Search by name or author', 'Поиск по названию или автору')}
        />
      </label>
    </div>
    {#if error}<p class="notice" role="alert">{t(error)}</p>{/if}
    <div class="projects" aria-busy={!loaded}>
      {#each projects as row (row.id)}
        <article>
          <button
            class="artwork"
            aria-label={row.name}
            onclick={() => run(row.id, () => session.openCloud(row))}
            disabled={active === row.id}
          >
            <ProjectArtwork project={row} />
          </button>
          <div class="summary">
            <div class="metadata">
              <button
                class="project-name"
                title={row.name}
                onclick={() => run(row.id, () => session.openCloud(row))}>{row.name}</button
              >
              <p title={row.author}>
                {row.author} <span aria-hidden="true">·</span>
                <span class="mono">{row.width} × {row.height} {tr('mm', 'мм')}</span>
              </p>
              <time datetime={row.modified}>{date(row.modified)}</time>
            </div>
            <div class="tools">
              <button
                type="button"
                class="icon-btn sm"
                title={tr('Duplicate', 'Создать копию')}
                aria-label={tr('Duplicate', 'Создать копию')}
                onclick={() =>
                  run(row.id, async () =>
                    session.openCloud(await api<CloudProject>(`/projects/${row.id}/duplicate`, 'POST')),
                  )}><Copy size={15} /></button
              >
              {#if row.owner_id === account.user?.id}
                <button
                  type="button"
                  class="icon-btn sm danger"
                  title={tr('Delete', 'Удалить')}
                  aria-label={tr('Delete', 'Удалить')}
                  onclick={() => run(row.id, () => remove(row))}><Trash2 size={15} /></button
                >
              {/if}
            </div>
          </div>
        </article>
      {:else}
        {#if loaded}
          <div class="empty">
            <LayoutGrid size={27} strokeWidth={1.4} /><strong
              >{search
                ? tr('No results', 'Ничего не найдено')
                : tr('No projects yet', 'Проектов пока нет')}</strong
            >
            {#if search}<button class="btn ghost small" onclick={() => (search = '')}
                >{tr('Clear search', 'Очистить поиск')}</button
              >{/if}
          </div>
        {/if}
      {/each}
    </div>
  </main>
</div>
<Queue bind:open={queue} />

<style>
  .library {
    height: 100%;
    overflow: auto;
  }
  header,
  .brand,
  .account,
  .actions,
  .filters,
  .heading,
  .tools {
    display: flex;
    align-items: center;
  }
  header {
    min-height: var(--ol-topbar-h);
    justify-content: space-between;
    gap: 16px;
    padding: 8px 20px;
    border-bottom: 1px solid var(--ol-border);
    background: var(--ol-surface);
  }
  .brand {
    gap: 8px;
    font-size: var(--ol-fs-lg);
    letter-spacing: -0.035em;
  }
  .account,
  .actions {
    gap: 8px;
  }
  .person {
    padding-left: 14px;
    margin-left: 6px;
    border-left: 1px solid var(--ol-border);
    max-width: 180px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  main {
    max-width: 1240px;
    margin: 0 auto;
    padding: clamp(20px, 4vw, 54px);
  }
  .heading {
    align-items: flex-end;
    justify-content: space-between;
    gap: 22px;
    flex-wrap: wrap;
    margin-bottom: 26px;
  }
  h1 {
    font-size: clamp(30px, 4vw, 42px);
    letter-spacing: -0.045em;
    line-height: 1.18;
    margin-bottom: 5px;
  }
  .filters {
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 20px;
    flex-wrap: wrap;
  }
  .search {
    position: relative;
    display: flex;
    align-items: center;
    width: min(100%, 315px);
    color: var(--ol-text-muted);
  }
  .search :global(svg) {
    position: absolute;
    left: 11px;
    pointer-events: none;
  }
  .filters .segmented button {
    flex: 0 0 auto;
    white-space: nowrap;
  }
  .search input {
    padding-left: 35px;
  }
  .projects {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 235px), 1fr));
    gap: 15px;
  }
  article {
    min-width: 0;
    border: 1px solid var(--ol-border);
    background: var(--ol-surface);
    border-radius: var(--ol-radius-lg);
    overflow: hidden;
  }
  article:hover {
    border-color: var(--ol-border-strong);
  }
  .artwork {
    width: 100%;
    aspect-ratio: 1.59;
    display: block;
    border: 0;
    border-bottom: 1px solid var(--ol-border);
    padding: 0;
    background:
      radial-gradient(var(--ol-border) 1px, transparent 1px) 0 0 / 12px 12px,
      var(--ol-bg);
  }
  .summary {
    padding: 12px;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 6px;
  }
  .metadata {
    min-width: 0;
  }
  .project-name {
    max-width: 100%;
    padding: 0;
    color: var(--ol-text);
    font-weight: 600;
    display: block;
    text-align: left;
    background: none;
    border: 0;
  }
  .project-name,
  .metadata p {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .metadata p,
  .metadata time {
    color: var(--ol-text-muted);
    font-size: var(--ol-fs-sm);
    margin-top: 4px;
  }
  .metadata time {
    display: block;
    font-size: var(--ol-fs-xs);
  }
  .danger:hover {
    color: var(--ol-stop);
  }
  .empty {
    grid-column: 1 / -1;
    min-height: 190px;
    display: grid;
    justify-items: center;
    place-content: center;
    gap: 10px;
    color: var(--ol-text-muted);
    border: 1px dashed var(--ol-border);
    border-radius: var(--ol-radius-lg);
  }
  .notice {
    margin: 0 0 16px;
    color: var(--ol-stop);
  }
  @media (max-width: 680px) {
    .person,
    .account :global(.machine-status) {
      display: none;
    }
    header {
      padding-inline: 12px;
    }
  }
</style>
