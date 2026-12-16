import type { Project } from 'libopenlaser/project';
import type { CompileResult } from '$lib/workers/protocol';
import { compileInWorker, SupersededError } from '../lib/cam-client';
import { editor } from './editor.svelte';

class Preview {
  result = $state.raw<CompileResult | null>(null);
  compiling = $state(false);
  error = $state('');
  private project: Project | null = null;
  private pending: Promise<CompileResult | null> | null = null;

  ensure() {
    const project = editor.project;
    if (!project) return Promise.resolve(null);
    if (this.project === project && this.pending) return this.pending;
    this.project = project;
    this.compiling = true;
    this.error = '';
    const request = compileInWorker({ project }).then((result) => {
      if (this.project !== project) return null;
      this.result = result;
      return result;
    }).catch((error: unknown) => {
      if (this.project === project && !(error instanceof SupersededError)) {
        this.error = String(error);
        this.result = null;
        this.pending = null;
      }
      return null;
    }).finally(() => {
      if (this.project === project) this.compiling = false;
    });
    this.pending = request;
    return request;
  }

  reset() {
    this.result = null;
    this.project = null;
    this.pending = null;
    this.compiling = false;
    this.error = '';
  }
}

export const preview = new Preview();
