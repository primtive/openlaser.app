import { deserializeProject, serializeProject, type Id, type Project } from 'libopenlaser/project';
import { getSetting, loadLocalProject, saveProjectLocally, setSetting } from '$lib/storage/db';
import { reportError } from '$lib/ui/errors';
import { account } from '../engraving/account.svelte';
import { api, readFile, upload, type CloudProject } from '../engraving/api';
import { cardDimensions } from '../engraving/card';
import { projectThumbnail } from '../lib/thumbnail';
import { editor } from './editor.svelte';

export const AUTOSAVE_DELAY_MS = 2000;

async function pngThumbnail(project: Project) {
  const { width, height } = cardDimensions(project);
  const svg = projectThumbnail(project, {
    bedWidth: width,
    bedHeight: height,
    originCorner: project.designCorner ?? 'bl',
  });
  const image = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    image.src = url;
    await image.decode();
    const thumbnail = document.createElement('canvas');
    thumbnail.width = Math.round((240 * width) / Math.max(width, height));
    thumbnail.height = Math.round((240 * height) / Math.max(width, height));
    thumbnail.getContext('2d')!.drawImage(image, 0, 0, thumbnail.width, thumbnail.height);
    return await new Promise<Blob>((resolve, reject) =>
      thumbnail.toBlob(
        (value) => (value ? resolve(value) : reject(new Error('Thumbnail unavailable'))),
        'image/png',
      ),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

class Session {
  autosave = $state<'idle' | 'pending' | 'saved' | 'error'>('idle');
  error = $state('');
  cloud = $state.raw<CloudProject | null>(null);
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastSaved: Project | null = null;
  private chain = Promise.resolve();
  private cloudByProject = new Map<string, CloudProject>();
  private images = new WeakMap<Blob, Promise<string>>();

  schedule(project: Project | null) {
    if (this.timer) clearTimeout(this.timer);
    if (!project || project === this.lastSaved || !account.user) return;
    this.autosave = 'pending';
    this.timer = setTimeout(() => void this.flush(project), AUTOSAVE_DELAY_MS);
    // Save the local draft early so browser exit during the debounce still recovers it.
    void this.writeDraft(project).catch((error) => reportError(error, 'Local draft'));
  }

  flush(project: Project | null = editor.project) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const userId = account.user?.id;
    if (!project || !userId) return this.chain;
    this.chain = this.chain.then(async () => {
      if (account.user?.id !== userId || project === this.lastSaved) return;
      try {
        await this.writeDraft(project);
        let previous = this.cloudByProject.get(project.id);
        if (previous && previous.owner_id !== userId) {
          if (!window.confirm('Сохранить изменения в своей копии проекта?')) {
            if (editor.project?.id === project.id) await this.openCloud(previous, false);
            return;
          }
          previous = undefined;
        }
        const { width, height } = cardDimensions(project);
        const bytes = await serializeProject(project);
        const [asset_id, thumbnail_id, ...images] = await Promise.all([
          upload(new Blob([bytes as BlobPart])),
          pngThumbnail(project).then(upload),
          ...Object.values(project.assets).map(({ data }) => {
            let pending = this.images.get(data);
            if (!pending) {
              pending = upload(data);
              this.images.set(data, pending);
              pending.catch(() => this.images.delete(data));
            }
            return pending;
          }),
        ]);
        const cloud = await api<CloudProject>(
          previous ? `/projects/${previous.id}` : '/projects',
          previous ? 'PATCH' : 'POST',
          {
            name: project.name,
            width,
            height,
            asset_id,
            thumbnail_id,
            images,
            settings: project.card ?? {},
            revision: previous?.revision ?? 0,
          },
        );
        this.cloudByProject.set(project.id, cloud);
        await setSetting(`project:${userId}:${project.id}`, cloud);
        this.lastSaved = project;
        if (editor.project?.id === project.id) {
          this.cloud = cloud;
          this.autosave = project === editor.project ? 'saved' : 'pending';
          this.error = '';
        }
      } catch (error) {
        this.autosave = 'error';
        this.error = (error as Error).message;
        reportError(error, 'Autosave');
      }
    });
    return this.chain;
  }

  async openCloud(row: CloudProject, savePrevious = true) {
    if (savePrevious) await this.flush();
    const project = {
      ...(await deserializeProject(await readFile(row.asset_id))),
      id: row.id,
      name: row.name,
    };
    this.cloud = row;
    this.cloudByProject.set(project.id, row);
    this.markSaved(project);
    await setSetting(`project:${account.user?.id}:${project.id}`, row);
    editor.open(project);
    await this.writeDraft(project);
  }

  private async writeDraft(project: Project) {
    const userId = account.user?.id;
    if (!userId) return;
    const { width, height } = cardDimensions(project);
    await saveProjectLocally(
      { ...project, id: `${userId}:${project.id}` },
      projectThumbnail(project, {
        bedWidth: width,
        bedHeight: height,
        originCorner: project.designCorner ?? 'bl',
      }),
    );
    if (editor.project?.id === project.id) await setSetting(`open:${userId}`, project.id);
  }

  async rememberOpen(id: Id | null) {
    const userId = account.user?.id;
    if (userId) await setSetting(`open:${userId}`, id);
    if (!id) this.cloud = null;
  }

  async restorable() {
    const userId = account.user?.id;
    const id = await getSetting<Id>(`open:${userId}`);
    if (!id) return;
    const row = await getSetting<CloudProject>(`project:${userId}:${id}`);
    this.cloud = row ?? null;
    if (row) this.cloudByProject.set(id, row);
    const draft = await loadLocalProject(`${userId}:${id}`) ?? await loadLocalProject(id);
    const project = draft ? { ...draft, id } : undefined;
    if (project && row && project.updatedAt <= row.modified) this.markSaved(project);
    return project;
  }

  markSaved(project: Project) {
    this.lastSaved = project;
    this.autosave = 'saved';
  }
}

export const session = new Session();
