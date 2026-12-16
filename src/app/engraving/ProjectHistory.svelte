<script lang="ts">
  import History from '@lucide/svelte/icons/history';
  import Dialog from '$lib/ui/Dialog.svelte';
  import { date, t, tr } from '$lib/i18n';
  import { confirm } from '$lib/ui/confirm.svelte';
  import { session } from '../state/session.svelte';
  import { editor } from '../state/editor.svelte';
  import { account } from './account.svelte';
  import { api, type CloudProject, type Version } from './api';

  let open = $state(false);
  let versions = $state.raw<Version[]>([]);
  let current = $state.raw<CloudProject | null>(null);
  let error = $state('');
  let loading = $state(false);

  async function show() {
    open = true;
    loading = true;
    versions = [];
    error = '';
    try {
      await session.flush();
      current = session.cloud;
      if (current) versions = await api<Version[]>(`/projects/${current.id}/versions`);
    } catch (e) {
      error = (e as Error).message;
    } finally {
      loading = false;
    }
  }

  async function restore(version: Version) {
    const row = current;
    if (
      !row ||
      !(await confirm({
        title: tr('Restore this version?', 'Восстановить версию?'),
        message: tr('The current design will remain in the history.', 'Текущий макет останется в истории.'),
        confirmLabel: tr('Restore', 'Восстановить'),
      }))
    )
      return;
    try {
      const restored = await api<CloudProject>(`/projects/${row.id}/restore`, 'POST', {
        version: version.revision,
        revision: row.revision,
      });
      await session.openCloud(restored, false);
      open = false;
    } catch (e) {
      error = (e as Error).message;
    }
  }
</script>

<button
  type="button"
  class="icon-btn"
  onclick={show}
  aria-label={tr('Version history', 'История версий')}
  title={tr('Version history', 'История версий')}
>
  <History size={18} />
</button>
<Dialog
  title={tr('Version history', 'История версий')}
  description={editor.project?.name}
  bind:open
  width={530}
>
  {#if error}<p role="alert">{t(error)}</p>{/if}
  {#if loading}<p class="muted">{tr('Loading versions…', 'Загрузка версий…')}</p>{/if}
  {#each versions as version (version.revision)}
    <article>
      <div>
        <strong>{version.name}</strong><span class="muted"> · #{version.revision}</span><br /><small
          class="muted">{date(version.created)}</small
        >
      </div>
      {#if version.revision === current?.revision}
        <span class="muted">{tr('Current', 'Текущая')}</span>
      {:else if current?.owner_id === account.user?.id}
        <button class="btn small" onclick={() => restore(version)}>{tr('Restore', 'Восстановить')}</button>
      {/if}
    </article>
  {:else}
    {#if !loading && !error}<p class="muted">
        {tr('Versions appear after the project is saved.', 'Версии появятся после сохранения проекта.')}
      </p>{/if}
  {/each}
</Dialog>

<style>
  article {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 0;
    gap: 16px;
    border-bottom: 1px solid var(--ol-border);
  }
  article:last-child {
    border-bottom: 0;
  }
</style>
