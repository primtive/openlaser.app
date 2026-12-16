<script lang="ts">
  import { onMount } from 'svelte';
  import ConfirmHost from '$lib/ui/ConfirmHost.svelte';
  import ErrorBoundary from '$lib/ui/ErrorBoundary.svelte';
  import Toaster from '$lib/ui/Toaster.svelte';
  import TooltipHost from '$lib/ui/TooltipHost.svelte';
  import Dialogs from './dialogs/Dialogs.svelte';
  import PrintSheet from './print/PrintSheet.svelte';
  import DropZone from './workspace/DropZone.svelte';
  import Workspace from './workspace/Workspace.svelte';
  import Library from './engraving/Library.svelte';
  import Login from './engraving/Login.svelte';
  import { account } from './engraving/account.svelte';
  import { api, ApiError, type User } from './engraving/api';
  import { editor } from './state/editor.svelte';
  import { preferences } from './state/preferences.svelte';
  import { route } from './state/route.svelte';
  import { session } from './state/session.svelte';
  import { fonts } from './state/fonts.svelte';
  import { installShortcuts } from './shortcuts';
  import HelpPage from './pages/HelpPage.svelte';
  import AboutPage from './pages/AboutPage.svelte';

  let ready = $state(false);
  let startupError = $state('');

  $effect(() => {
    const theme = preferences.value.theme;
    document.documentElement.lang = preferences.value.language;
    if (theme === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
  });

  $effect(() => {
    if (!account.user) return;
    session.schedule(editor.project);
  });

  $effect(() => {
    document.title = editor.project ? `${editor.project.name} · InnoEngrave` : 'InnoEngrave';
  });

  $effect(() => {
    if (!account.user) return;
    const stop = account.connect();
    const unbind = installShortcuts();
    return () => {
      stop();
      unbind();
    };
  });

  onMount(() => {
    void (async () => {
      void fonts.init();
      void preferences.load();
      try {
        account.user = await api<User>('/auth/me');
        if (sessionStorage.getItem('innoengrave.working') === '1') {
          const restored = await session.restorable();
          if (restored) editor.open(restored);
        }
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 401)) startupError = (e as Error).message;
      } finally {
        ready = true;
      }
    })();
  });

  $effect(() => {
    if (ready) sessionStorage.setItem('innoengrave.working', editor.project ? '1' : '0');
  });
</script>

{#if ready}
  {#if !account.user}
    <Login {startupError} />
  {:else}
    <div class="app" hidden={route.page !== 'app'}>
      <ErrorBoundary name="InnoEngrave">
        {#if editor.hasDocument}<Workspace />{:else}<Library />{/if}
      </ErrorBoundary>
    </div>
    {#if route.page === 'help'}<HelpPage />{:else if route.page === 'about'}<AboutPage />{/if}
    <ErrorBoundary name="Dialogs"><Dialogs /></ErrorBoundary>
    <DropZone />
    <PrintSheet />
  {/if}
{/if}

<ConfirmHost />
<Toaster />
<TooltipHost />

<style>
  .app {
    height: 100%;
  }
  @media print {
    .app {
      display: none;
    }
  }
</style>
