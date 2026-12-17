export type Overlay = 'help' | 'about' | 'queue';

function editorPath(id: string): string {
  return `/editor/${encodeURIComponent(id)}`;
}

function projectId(path: string): string | null {
  const match = /^\/editor\/([\w-]+)\/?$/.exec(path);
  return match?.[1] ?? null;
}

class Route {
  overlay = $state<Overlay | null>(null);
  projectId = $state<string | null>(null);
  jobId = $state<string | undefined>();

  constructor() {
    if (typeof window === 'undefined') return;
    const legacy = /^#\/?(help|about)$/.exec(location.hash);
    if (legacy && location.pathname === '/') {
      history.replaceState(history.state, '', `/${legacy[1]}${location.search}`);
    }
    this.read();
    window.addEventListener('popstate', () => this.read());
  }

  private read(): void {
    const path = location.pathname.replace(/\/$/, '');
    const overlay = path === '/help' || path === '/about' || path === '/queue' ? path.slice(1) : null;
    this.overlay = overlay as Overlay | null;
    this.projectId = projectId(overlay ? (history.state?.returnPath ?? '/') : path);
    this.jobId =
      overlay === 'queue' ? (new URLSearchParams(location.search).get('job') ?? undefined) : undefined;
  }

  private navigate(path: string, state: { returnPath: string } | null = null): void {
    if (location.pathname + location.search === path) return;
    history.pushState(state, '', path);
    this.read();
  }

  openProject(id: string): void {
    this.navigate(editorPath(id));
  }

  useSavedId(draftId: string, savedId: string): void {
    if (location.pathname !== editorPath(draftId) || draftId === savedId) return;
    history.replaceState(history.state, '', editorPath(savedId));
    this.read();
  }

  library(replace = false): void {
    if (replace) {
      history.replaceState(null, '', '/');
      this.read();
    } else {
      this.navigate('/');
    }
  }

  go(overlay: Overlay, jobId?: string): void {
    const path = `/${overlay}${jobId ? `?job=${encodeURIComponent(jobId)}` : ''}`;
    if (this.overlay) {
      history.replaceState(history.state, '', path);
      this.read();
      return;
    }
    this.navigate(path, { returnPath: this.projectId ? editorPath(this.projectId) : '/' });
  }

  dismiss(): void {
    if (!this.overlay) return;
    if (history.state?.returnPath) history.back();
    else this.library(true);
  }
}

export const route = new Route();
