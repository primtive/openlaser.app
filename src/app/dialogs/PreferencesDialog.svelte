<script lang="ts">
  import Dialog from '$lib/ui/Dialog.svelte';
  import type { ThemePreference } from '$lib/storage/preferences';
  import { preferences } from '../state/preferences.svelte';
  import { ui } from '../state/ui.svelte';

  const p = $derived(preferences.value);
  const THEMES: Array<{ id: ThemePreference; label: string }> = [
    { id: 'system', label: 'System' },
    { id: 'dark', label: 'Dark' },
    { id: 'light', label: 'Light' },
  ];
</script>

<Dialog bind:open={ui.preferencesOpen} title="Preferences" width={480} testid="preferences-dialog">
  <div class="stack">
    <div class="field">
      Theme
      <div class="segmented" role="group" aria-label="Theme">
        {#each THEMES as t (t.id)}
          <button
            type="button"
            aria-pressed={p.theme === t.id}
            onclick={() => preferences.update({ theme: t.id })}>{t.label}</button
          >
        {/each}
      </div>
    </div>

  </div>
</Dialog>

<style>
  .stack { display: flex; flex-direction: column; gap: 12px; }
</style>
