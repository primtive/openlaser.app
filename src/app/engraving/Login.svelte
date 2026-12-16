<script lang="ts">
  import { t, tr } from '$lib/i18n';
  import { preferences } from '../state/preferences.svelte';
  import Logo from '$lib/ui/Logo.svelte';
  import { account } from './account.svelte';

  let email = $state('');
  let error = $state('');
  let busy = $state(false);
  let { startupError = '' }: { startupError?: string } = $props();

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    error = '';
    try {
      await account.login(email);
    } catch (e) {
      error = (e as Error).message;
    } finally {
      busy = false;
    }
  }
</script>

<main>
  <form onsubmit={submit}>
    <div class="brand">
      <Logo size={36} wordmark={false} />
      <h1>InnoEngrave</h1>
    </div>
    <label
      >{tr('Email address', 'Электронная почта')}
      <input class="input" type="email" bind:value={email} autocomplete="email" required maxlength="320" />
    </label>
    {#if error || startupError}<p role="alert">{t(error || startupError)}</p>{/if}
    <button class="btn signal" disabled={busy}
      >{busy ? tr('Signing in…', 'Входим…') : tr('Sign in', 'Войти')}</button
    >
    <div class="segmented" role="group" aria-label={tr('Language', 'Язык')}>
      <button
        type="button"
        aria-pressed={preferences.value.language === 'en'}
        onclick={() => preferences.update({ language: 'en' })}>English</button
      >
      <button
        type="button"
        aria-pressed={preferences.value.language === 'ru'}
        onclick={() => preferences.update({ language: 'ru' })}>Русский</button
      >
    </div>
  </form>
</main>

<style>
  main {
    display: grid;
    min-height: 100%;
    place-items: center;
    padding: 24px;
  }
  form {
    display: grid;
    gap: 16px;
    width: min(360px, 100%);
    padding: 24px;
    border: 1px solid var(--ol-border);
    border-radius: 12px;
    background: var(--ol-surface);
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  h1 {
    margin: 0;
    font-size: 22px;
  }
  label {
    display: grid;
    gap: 6px;
  }

  p {
    margin: 0;
    color: var(--ol-stop);
  }
</style>
