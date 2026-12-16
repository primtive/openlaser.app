<script lang="ts">
  import { t as T } from '$lib/i18n';
  import { tr } from '$lib/i18n';
  import Dialog from '$lib/ui/Dialog.svelte';
  import type { ThemePreference } from '$lib/storage/preferences';
  import { preferences } from '../state/preferences.svelte';
  import { ui } from '../state/ui.svelte';

  const languages = [
    { id: 'en', label: 'English' },
    { id: 'ru', label: 'Русский' },
  ] as const;
  const p = $derived(preferences.value);
  const THEMES: Array<{ id: ThemePreference; label: string }> = [
    { id: 'system', label: 'System' },
    { id: 'dark', label: 'Dark' },
    { id: 'light', label: 'Light' },
  ];
</script>

<Dialog
  bind:open={ui.preferencesOpen}
  title={tr('Preferences', 'Настройки')}
  width={480}
  testid="preferences-dialog"
>
  <div class="stack">
    <div class="field">
      {tr('Language', 'Язык')}
      <div class="segmented" role="group" aria-label={tr('Language', 'Язык')}>
        {#each languages as language (language.id)}
          <button
            type="button"
            aria-pressed={p.language === language.id}
            onclick={() => preferences.update({ language: language.id })}>{language.label}</button
          >
        {/each}
      </div>
    </div>
    <div class="field">
      {T('Theme')}
      <div class="segmented" role="group" aria-label={T('Theme')}>
        {#each THEMES as t (t.id)}
          <button
            type="button"
            aria-pressed={p.theme === t.id}
            onclick={() => preferences.update({ theme: t.id })}>{T(t.label)}</button
          >
        {/each}
      </div>
    </div>
  </div>
</Dialog>

<style>
  .stack {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
</style>
