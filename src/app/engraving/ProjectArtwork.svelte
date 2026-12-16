<script lang="ts">
  import ImageIcon from '@lucide/svelte/icons/image';
  import { deserializeProject } from 'libopenlaser/project';
  import { readFile, type CloudProject } from './api';
  import { renderThumbnail } from '../lib/thumbnail';

  let { project }: { project: CloudProject } = $props();
  let frame: HTMLDivElement;
  let visible = $state(false);
  let failed = $state(false);
  let generated = $state('');

  $effect(() => {
    if (!frame) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          visible = true;
          observer.disconnect();
        }
      },
      { rootMargin: '120px' },
    );
    observer.observe(frame);
    return () => observer.disconnect();
  });

  $effect(() => {
    const asset = project.asset_id;
    const stored = project.settings?.thumbnail_version === 2 && project.thumbnail_id;
    if (!visible || (stored && !failed)) return;
    let cancelled = false;
    let url = '';
    generated = '';
    void readFile(asset)
      .then(deserializeProject)
      .then(renderThumbnail)
      .then((blob) => {
        if (!cancelled) generated = url = URL.createObjectURL(blob);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  });
</script>

<div class="art" bind:this={frame}>
  {#if generated || (project.thumbnail_id && !failed)}
    <img
      src={generated || `/api/assets/${project.thumbnail_id}/thumbnail`}
      alt=""
      loading="lazy"
      onerror={() => (failed = true)}
    />
  {:else}
    <ImageIcon size={26} strokeWidth={1.4} />
  {/if}
</div>

<style>
  .art {
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
    min-height: 0;
    color: var(--ol-text-dim);
  }
  img {
    max-width: 78%;
    max-height: 82%;
    object-fit: contain;
    border-radius: 7px;
    border: 1px solid #ffffff24;
    box-shadow: 0 7px 18px #0005;
    background: #14171b;
  }
</style>
