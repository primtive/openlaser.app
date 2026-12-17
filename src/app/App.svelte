<script lang="ts">
  import { onMount, untrack } from 'svelte';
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
  import Queue from './engraving/Queue.svelte';
  import { tr } from '$lib/i18n';
  import { toast } from '$lib/ui/toasts.svelte';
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
  const editorVisible = $derived(
    !!route.projectId && (route.projectId === editor.project?.id || route.projectId === session.cloud?.id),
  );

  $effect(() => {
    const id = route.projectId;
    if (!account.user) {
      editor.close();
      session.cloud = null;
      return;
    }
    if (!id || untrack(() => editorVisible)) return;

    let active = true;
    const isCurrent = () => active && route.projectId === id;
    void (async () => {
      await session.flush();
      if (isCurrent()) await session.openById(id, isCurrent);
    })().catch(() => {
      if (!isCurrent()) return;
      toast.error(tr('Could not open the project.', 'Не удалось открыть проект.'));
      route.library(true);
    });
    return () => {
      active = false;
    };
  });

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
    document.title = editorVisible && editor.project ? `${editor.project.name} · InnoEngrave` : 'InnoEngrave';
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
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 401)) startupError = (e as Error).message;
      } finally {
        ready = true;
      }
    })();
  });
</script>

{#if ready}
  {#if !account.user}
    <Login {startupError} />
  {:else}
    <div class="app" hidden={route.overlay === 'help' || route.overlay === 'about'}>
      <ErrorBoundary name="InnoEngrave">
        {#if editorVisible}<Workspace />
        {:else if route.projectId}<p role="status">{tr('Opening project…', 'Открываем проект…')}</p>
        {:else}<Library />{/if}
      </ErrorBoundary>
    </div>
    {#if route.overlay === 'help'}<HelpPage />{:else if route.overlay === 'about'}<AboutPage />{/if}
    <Queue
      bind:open={
        () => route.overlay === 'queue',
        (open) => {
          if (!open) route.dismiss();
        }
      }
      focusId={route.jobId}
    />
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
