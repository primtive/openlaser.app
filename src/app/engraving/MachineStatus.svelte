<script lang="ts">
  import { account } from './account.svelte';
  import { t, tr } from '$lib/i18n';
  const labels: Record<string, [string, string]> = {
    disconnected: ['Laser disconnected', 'Гравер отключён'],
    connecting: ['Connecting', 'Подключение'],
    ready: ['Laser ready', 'Гравер готов'],
    busy: ['Engraving', 'Идёт гравировка'],
    error: ['Connection error', 'Ошибка подключения'],
    unknown: ['Laser status unknown', 'Статус гравера неизвестен'],
  };
</script>

<span
  role="status"
  class="machine-status"
  data-state={account.machine.state}
  title={t(account.machine.detail ?? '')}
>
  <i aria-hidden="true"></i>{tr(...(labels[account.machine.state] ?? labels.unknown))}
</span>

<style>
  span {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    white-space: nowrap;
    color: var(--ol-text-muted);
    font-size: var(--ol-fs-sm);
  }
  i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--ol-text-dim);
  }
  [data-state='ready'] i {
    background: var(--ol-go);
  }
  [data-state='connecting'] i,
  [data-state='busy'] i {
    background: var(--ol-hold);
  }
  [data-state='error'] i {
    background: var(--ol-stop);
  }
</style>
