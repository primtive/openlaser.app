<script lang="ts">
  import Dialog from '$lib/ui/Dialog.svelte';
  import Maximize2 from '@lucide/svelte/icons/maximize-2';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import ListOrdered from '@lucide/svelte/icons/list-ordered';
  import Copy from '@lucide/svelte/icons/copy';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import Repeat2 from '@lucide/svelte/icons/repeat-2';
  import ImageIcon from '@lucide/svelte/icons/image';
  import XCircle from '@lucide/svelte/icons/circle-x';
  import { date, t, tr } from '$lib/i18n';
  import { toast } from '$lib/ui/toasts.svelte';
  import { account } from './account.svelte';
  import { api, type Job, type JobDetails } from './api';
  import MachineStatus from './MachineStatus.svelte';

  const activeStates = ['draft', 'preparing', 'queued', 'ready', 'running', 'paused', 'unknown'];
  const statusLabels: Record<string, [string, string]> = {
    draft: ['Draft', 'Черновик'],
    preparing: ['Preparing', 'Подготовка'],
    queued: ['Waiting', 'В очереди'],
    ready: ['Ready', 'Готово'],
    running: ['Running', 'Выполняется'],
    completed: ['Completed', 'Завершено'],
    cancelled: ['Cancelled', 'Отменено'],
    paused: ['Paused', 'Пауза'],
    failed: ['Failed', 'Ошибка'],
    unknown: ['Check required', 'Требует проверки'],
  };
  const labels = (state: string) => tr(...(statusLabels[state] ?? statusLabels.unknown));
  const preset = (value: string) =>
    ['InnoEngrave Default', 'cards', 'Cards', 'Карточки'].includes(value) ? tr('Cards', 'Карточки') : value;

  let { open = $bindable(false), focusId = undefined }: { open?: boolean; focusId?: string } = $props();
  let jobs = $state.raw<Job[]>([]);
  let details = $state.raw<JobDetails | null>(null);
  let tab = $state<'active' | 'history'>('active');
  let selected = $state('');
  let error = $state('');
  let busy = $state(false);
  let pendingDelete = $state('');
  let loaded = $state(false);
  let observedFocus = '';
  let failedImages = $state<Record<string, boolean>>({});
  const active = $derived(jobs.filter((job) => activeStates.includes(job.state)));
  const history = $derived(jobs.filter((job) => !activeStates.includes(job.state)).toReversed());
  const rows = $derived(tab === 'active' ? active : history);
  const job = $derived(rows.find((row) => row.id === selected) ?? rows[0]);
  const info = $derived(details?.id === job?.id ? details : null);

  $effect(() => {
    void account.revision;
    if (!open) return;
    let cancelled = false;
    void api<Job[]>('/jobs')
      .then((result) => {
        if (!cancelled) {
          jobs = result;
          loaded = true;
        }
      })
      .catch((e) => {
        if (!cancelled) error = e.message;
      });
    return () => {
      cancelled = true;
    };
  });
  $effect(() => {
    if (open && focusId && focusId !== observedFocus) {
      observedFocus = focusId;
      selected = focusId;
      tab = 'active';
    }
  });
  $effect(() => {
    void account.revision;
    const id = job?.id;
    if (!open || !id) return;
    let cancelled = false;
    void api<JobDetails>(`/jobs/${id}`)
      .then((result) => {
        if (!cancelled) details = result;
      })
      .catch((e) => {
        if (!cancelled) error = e.message;
      });
    return () => {
      cancelled = true;
    };
  });

  async function action(target: Job, operation: 'cancel' | 'duplicate') {
    if (busy) return;
    busy = true;
    error = '';
    try {
      const result = await api<Job>(`/jobs/${target.id}/${operation}`, 'POST');
      jobs = await api<Job[]>('/jobs');
      selected = result.id;
      tab = operation === 'cancel' ? 'history' : 'active';
    } catch (e) {
      error = (e as Error).message;
    } finally {
      busy = false;
    }
  }

  async function deleteJob(target: Job) {
    if (busy) return;
    busy = true;
    try {
      error = '';
      await api(`/jobs/${target.id}`, 'DELETE');
      jobs = jobs.filter((row) => row.id !== target.id);
      selected = '';
      pendingDelete = '';
      toast.success(tr('Job deleted', 'Задание удалено'));
    } catch (e) {
      error = (e as Error).message;
    } finally {
      busy = false;
    }
  }

  async function copy(id: string) {
    try {
      await navigator.clipboard.writeText(id);
      toast.success(tr('Job ID copied', 'ID задания скопирован'));
    } catch {
      error = tr(
        'Clipboard unavailable. Select the job ID to copy it.',
        'Буфер обмена недоступен. Выделите ID задания и скопируйте его.',
      );
    }
  }
</script>

{#snippet artwork(item: Job)}
  {#if failedImages[item.id]}<ImageIcon size={24} strokeWidth={1.4} />
  {:else}<img
      src={`/api/jobs/${item.id}/preview`}
      alt=""
      onerror={() => (failedImages[item.id] = true)}
    />{/if}
{/snippet}

<Dialog title={tr('Print queue', 'Очередь печати')} bind:open width={960}>
  <div class="connection">
    <MachineStatus />
    <p>{tr('An operator starts each job at the laser.', 'Каждое задание запускает оператор у гравера.')}</p>
  </div>
  {#if error}<p class="error" role="alert">{t(error)}</p>{/if}
  <div class="layout">
    <div class="list">
      <div class="segmented" role="group" aria-label={tr('Queue filters', 'Фильтры очереди')}>
        <button
          aria-pressed={tab === 'active'}
          onclick={() => {
            tab = 'active';
            selected = '';
          }}>{tr('Active', 'Текущие')} <span>{active.length}</span></button
        >
        <button
          aria-pressed={tab === 'history'}
          onclick={() => {
            tab = 'history';
            selected = '';
          }}>{tr('History', 'История')} <span>{history.length}</span></button
        >
      </div>
      <div class="rows">
        {#each rows as item, index (item.id)}
          <button
            class="row"
            class:chosen={job?.id === item.id}
            aria-pressed={job?.id === item.id}
            onclick={() => {
              selected = item.id;
              pendingDelete = '';
            }}
          >
            <span class="thumb">{@render artwork(item)}</span>
            <span class="caption">
              <strong>{item.name}</strong>
              <span>{tab === 'active' ? `${index + 1}. ` : ''}{item.author} · {labels(item.state)}</span>
            </span>
            <ChevronRight size={15} />
          </button>
        {:else}
          <div class="empty">
            <ListOrdered size={25} strokeWidth={1.4} />{loaded
              ? tab === 'active'
                ? tr('The queue is empty', 'Очередь пуста')
                : tr('No past jobs', 'История пока пуста')
              : tr('Loading…', 'Загрузка…')}
          </div>
        {/each}
      </div>
    </div>
    {#if job}
      <section class="details">
        <div class="large">
          {@render artwork(job)}
          {#if !failedImages[job.id]}
            <a
              class="icon-btn sm expand"
              href={`/api/jobs/${job.id}/preview`}
              target="_blank"
              rel="noopener"
              aria-label={tr('Open full-size preview', 'Открыть предпросмотр в полном размере')}
              title={tr('Open full-size preview', 'Открыть предпросмотр в полном размере')}
              ><Maximize2 size={15} /></a
            >
          {/if}
        </div>
        <div class="job-header">
          <h3>{job.name}</h3>
          <span class="job-status" data-state={job.state} role="status">{labels(job.state)}</span>
        </div>
        {#if job.detail}<p class="muted">{t(job.detail)}</p>{/if}
        <dl>
          <div>
            <dt>{tr('Size', 'Размер')}</dt>
            <dd class="mono">{job.width} × {job.height} {tr('mm', 'мм')}</dd>
          </div>
          <div>
            <dt>{tr('Preset', 'Пресет')}</dt>
            <dd>{preset(job.preset)}</dd>
          </div>
          <div>
            <dt>{tr('Submitted by', 'Автор')}</dt>
            <dd>{job.author}</dd>
          </div>
          <div>
            <dt>{tr('Submitted', 'Отправлено')}</dt>
            <dd>{date(job.created)}</dd>
          </div>
        </dl>
        <div class="job-id">
          <code>{job.id}</code>
          <button
            type="button"
            class="icon-btn sm"
            aria-label={tr('Copy job ID', 'Скопировать ID задания')}
            title={tr('Copy job ID', 'Скопировать ID задания')}
            onclick={() => copy(job!.id)}><Copy size={15} /></button
          >
        </div>
        {#if info?.settings?.layers?.some((layer) => layer.output)}
          <details class="timeline">
            <summary>{tr('Output layers', 'Слои в задании')}</summary>
            <ul>
              {#each info.settings.layers.filter((layer) => layer.output) as layer, index (layer.id ?? index)}
                <li>
                  <span>{layer.name}</span><span class="muted"
                    >{t({ line: 'Line', fill: 'Fill', image: 'Image' }[layer.mode] ?? layer.mode)}</span
                  >
                </li>
              {/each}
            </ul>
          </details>
        {/if}
        {#if info?.events.length}
          <details class="timeline">
            <summary>{tr('Activity', 'События задания')}</summary>
            <ol>
              {#each info.events.toReversed() as event (event.id)}
                <li>
                  <span
                    >{labels(event.state)}{#if event.detail}
                      · {t(event.detail)}{/if}</span
                  ><time datetime={event.created}>{date(event.created)}</time>
                </li>
              {/each}
            </ol>
          </details>
        {/if}
        <div class="buttons">
          {#if ['queued', 'ready'].includes(job.state) && job.owner_id === account.user?.id}
            <button class="btn ghost" disabled={busy} onclick={() => action(job!, 'cancel')}
              ><XCircle size={16} />{tr('Cancel job', 'Отменить задание')}</button
            >
          {:else if ['completed', 'failed', 'cancelled', 'unknown'].includes(job.state)}
            <button class="btn" disabled={busy} onclick={() => action(job!, 'duplicate')}
              ><Repeat2 size={17} />{tr('Queue again', 'Поставить в очередь снова')}</button
            >
          {/if}
          {#if tab === 'history' && job.owner_id === account.user?.id && ['completed', 'failed', 'cancelled'].includes(job.state) && pendingDelete !== job.id}
            <button class="btn ghost danger" disabled={busy} onclick={() => (pendingDelete = job!.id)}>
              <Trash2 size={16} />{tr('Delete from history', 'Удалить из истории')}
            </button>
          {/if}
        </div>
        {#if pendingDelete === job.id}
          <div class="delete-confirm">
            <p>{tr(`Delete “${job.name}” permanently?`, `Удалить «${job.name}» навсегда?`)}</p>
            <div class="buttons">
              <button class="btn ghost" disabled={busy} onclick={() => (pendingDelete = '')}
                >{t('Cancel')}</button
              >
              <button class="btn signal" disabled={busy} onclick={() => deleteJob(job!)}
                >{tr('Delete permanently', 'Удалить навсегда')}</button
              >
            </div>
          </div>
        {/if}
      </section>
    {:else}
      <div class="empty desktop">
        {tr(
          'Job details and the engraving preview appear here.',
          'Здесь появятся детали задания и предпросмотр гравировки.',
        )}
      </div>
    {/if}
  </div>
</Dialog>

<style>
  .connection {
    display: flex;
    align-items: center;
    gap: 12px;
    justify-content: space-between;
    flex-wrap: wrap;
    color: var(--ol-text-muted);
    margin-bottom: 14px;
  }
  .layout {
    display: grid;
    grid-template-columns: minmax(220px, 0.8fr) minmax(280px, 1.25fr);
    border: 1px solid var(--ol-border);
    border-radius: var(--ol-radius-lg);
    overflow: hidden;
  }
  .list {
    padding: 10px;
    border-right: 1px solid var(--ol-border);
    min-width: 0;
  }
  .segmented span {
    margin-left: 4px;
    opacity: 0.7;
    font-family: var(--ol-font-mono);
  }
  .rows {
    display: grid;
    gap: 4px;
    margin-top: 8px;
    max-height: 510px;
    overflow-y: auto;
  }
  .row {
    display: flex;
    align-items: center;
    text-align: left;
    gap: 9px;
    padding: 7px;
    width: 100%;
    border: 1px solid transparent;
    border-radius: var(--ol-radius-md);
    background: transparent;
    min-width: 0;
  }
  .row:hover,
  .row.chosen {
    background: var(--ol-surface-2);
  }
  .row.chosen {
    border-color: var(--ol-border-strong);
  }
  .row :global(svg) {
    flex: none;
    color: var(--ol-text-dim);
  }
  .thumb,
  .large {
    position: relative;
    display: grid;
    place-items: center;
    background: var(--ol-bg);
    overflow: hidden;
  }
  .thumb {
    height: 38px;
    width: 53px;
    flex: none;
    border-radius: 5px;
  }
  .thumb img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
  }
  .caption {
    flex: 1;
    min-width: 0;
  }
  .caption > * {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .caption span,
  .timeline time {
    color: var(--ol-text-muted);
    font-size: var(--ol-fs-xs);
  }
  .empty {
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 10px;
    min-height: 130px;
    padding: 20px;
    color: var(--ol-text-muted);
    text-align: center;
  }
  .details {
    padding: 14px;
    min-width: 0;
    display: grid;
    gap: 10px;
    align-content: start;
  }
  .large {
    position: relative;
    height: clamp(148px, 26vh, 245px);
    border: 1px solid var(--ol-border);
    border-radius: 8px;
  }
  .large img {
    position: absolute;
    inset: 6%;
    height: 88%;
    width: 88%;
    object-fit: contain;
  }
  .expand {
    position: absolute;
    right: 7px;
    bottom: 7px;
    background: var(--ol-surface);
  }
  .job-header,
  .job-id,
  .buttons,
  .timeline li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  h3 {
    min-width: 0;
    overflow-wrap: anywhere;
    font-size: var(--ol-fs-lg);
  }
  .job-status {
    white-space: nowrap;
    padding: 3px 8px;
    border-radius: var(--ol-radius-sm);
    background: var(--ol-surface-2);
  }
  .job-status[data-state='completed'] {
    color: var(--ol-go);
  }
  .job-status[data-state='unknown'],
  .job-status[data-state='failed'],
  .error {
    color: var(--ol-stop);
  }
  dl {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px 12px;
    margin: 0;
  }
  dt {
    color: var(--ol-text-muted);
    font-size: var(--ol-fs-xs);
  }
  dd {
    margin: 1px 0 0;
    overflow-wrap: anywhere;
  }
  .job-id {
    border-top: 1px solid var(--ol-border);
    padding-top: 4px;
    color: var(--ol-text-muted);
  }
  code {
    font: var(--ol-fs-xs) var(--ol-font-mono);
    overflow-wrap: anywhere;
  }
  summary {
    cursor: pointer;
    color: var(--ol-text-muted);
  }
  ol,
  ul {
    padding: 0;
    list-style: none;
  }
  .timeline li {
    margin: 4px 0;
    gap: 12px;
  }
  .delete-confirm {
    display: grid;
    gap: 8px;
    padding: 10px;
    border: 1px solid var(--ol-border);
    border-radius: var(--ol-radius-md);
  }
  .buttons .danger:hover {
    color: var(--ol-stop);
  }
  .buttons {
    flex-wrap: wrap;
    justify-content: flex-end;
  }
  @media (max-width: 690px) {
    .layout {
      grid-template-columns: 1fr;
    }
    .list {
      border: 0;
      border-bottom: 1px solid var(--ol-border);
    }
    .rows {
      max-height: 180px;
    }
    .desktop {
      display: none;
    }
  }
</style>
