<script lang="ts">
  import { account } from './account.svelte';
  const labels: Record<string, string> = {
    disconnected: 'Гравер отключён', connecting: 'Подключение', ready: 'Гравер готов',
    busy: 'Выполняется задание', error: 'Ошибка подключения', unknown: 'Состояние неизвестно',
  };
</script>
<span role="status" class:ready={account.machine.state === 'ready'} title={account.machine.detail ?? ''}>
  {labels[account.machine.state] ?? labels.unknown}
</span>
<style>
  span { color:var(--ol-text-muted); }
  .ready { color:var(--ol-go); }
</style>
