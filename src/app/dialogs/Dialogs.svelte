<script lang="ts">
  import ErrorBoundary from '$lib/ui/ErrorBoundary.svelte';
  import VectorImportDialog from './VectorImportDialog.svelte';
  import PreferencesDialog from './PreferencesDialog.svelte';
  import ShortcutsDialog from './ShortcutsDialog.svelte';
  import PrintDialog from './PrintDialog.svelte';
  import TraceDialog from './TraceDialog.svelte';
</script>

<ErrorBoundary name="Import" compact><VectorImportDialog /></ErrorBoundary>
<ErrorBoundary name="Preferences" compact><PreferencesDialog /></ErrorBoundary>
<ErrorBoundary name="Shortcuts" compact><ShortcutsDialog /></ErrorBoundary>
<ErrorBoundary name="Print" compact><PrintDialog /></ErrorBoundary>
<ErrorBoundary name="Trace" compact><TraceDialog /></ErrorBoundary>
