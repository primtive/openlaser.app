<script lang="ts">
  import ErrorBoundary from '$lib/ui/ErrorBoundary.svelte';
  import CanvasView from '../canvas/CanvasView.svelte';
  import { editor } from '../state/editor.svelte';
  import { textOutlines } from '../state/text.svelte';
  import TopBar from './TopBar.svelte';
  import ToolRail from './ToolRail.svelte';
  import SelectionBar from './SelectionBar.svelte';
  import LayersPanel from './LayersPanel.svelte';
  import SelectionInspector from '../inspector/SelectionInspector.svelte';
  import StatusBar from './StatusBar.svelte';
  import CardSettings from '../engraving/CardSettings.svelte';
  import JobControls from '../engraving/JobControls.svelte';
  import JobPreview from '../engraving/JobPreview.svelte';

  $effect(() => {
    if (editor.project) textOutlines.ensureAll(editor.project);
  });
</script>

<div class="workspace" data-testid="workspace">
  <ErrorBoundary name="Top bar" compact><TopBar /></ErrorBoundary>
  <div class="body">
    <ErrorBoundary name="Tools" compact><ToolRail /></ErrorBoundary>
    <main class="center">
      {#if editor.view === 'design'}
        <ErrorBoundary name="Selection bar" compact><SelectionBar /></ErrorBoundary>
        <ErrorBoundary name="Canvas"><CanvasView /></ErrorBoundary>
      {:else}
        <ErrorBoundary name="Preview"><JobPreview mode={editor.view} /></ErrorBoundary>
      {/if}
    </main>
    <aside class="side">
      <div class="side-scroll">
        <CardSettings />
        <ErrorBoundary name="Layers"><LayersPanel /></ErrorBoundary>
        <ErrorBoundary name="Inspector"><SelectionInspector /></ErrorBoundary>
      </div>
      <JobControls />
    </aside>
  </div>
  <footer class="foot"><StatusBar /></footer>
</div>

<style>
  .workspace {
    height: 100%;
    display: flex;
    flex-direction: column;
    background: var(--ol-bg);
    min-width: 1100px;
  }

  .body {
    flex-grow: 1;
    display: flex;
    min-height: 0;
  }

  .center {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .side {
    width: 360px;
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    border-left: 1px solid var(--ol-border);
    background: var(--ol-surface);
    min-height: 0;
  }

  .side-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
  }

  .foot {
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    border-top: 1px solid var(--ol-border);
    background: var(--ol-surface);
  }
</style>
