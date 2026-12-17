import { deserializeProject, serializeProject, type Id, type Project } from 'libopenlaser/project';
import { getSetting, loadLocalProject, saveProjectLocally, setSetting } from '$lib/storage/db';
import { tr } from '$lib/i18n';
import { confirm } from '$lib/ui/confirm.svelte';
import { preview } from './preview.svelte';
import { reportError } from '$lib/ui/errors';
import { account } from '../engraving/account.svelte';
import { api, readFile, upload, type CloudProject } from '../engraving/api';
import { cardDimensions } from '../engraving/card';
import { projectThumbnail } from '../lib/thumbnail';
import { renderThumbnail } from '../lib/cam-client';
import { editor } from './editor.svelte';
import { route } from './route.svelte';

export const AUTOSAVE_DELAY_MS = 2000;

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
          if (
            !(await confirm({
              title: tr('Save a copy?', 'Сохранить копию?'),
              message: tr(
                'The original belongs to another author. Save your edits in a new project.',
                'Оригинал принадлежит другому автору. Изменения можно сохранить в новом проекте.',
              ),
              confirmLabel: tr('Save copy', 'Сохранить копию'),
            }))
          ) {
            if (editor.project?.id === project.id) await this.openCloud(previous, false);
            return;
          }
          previous = undefined;
        }
        const { width, height } = cardDimensions(project);
        const bytes = await serializeProject(project);
        const [asset_id, thumbnail_id, ...images] = await Promise.all([
          upload(new Blob([bytes as BlobPart])),
          renderThumbnail(project)
            .then(upload)
            .catch(() => null),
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
            settings: { ...project.card, thumbnail_version: thumbnail_id ? 3 : 0 },
            revision: previous?.revision ?? 0,
          },
        );
        this.cloudByProject.set(project.id, cloud);
        await setSetting(`project:${userId}:${project.id}`, cloud);
        this.lastSaved = project;
        if (editor.project?.id === project.id) {
          this.cloud = cloud;
          route.useSavedId(project.id, cloud.id);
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

  async openCloud(source: CloudProject, savePrevious = true, isCurrent = () => true) {
    const row = $state.snapshot(source);
    if (savePrevious) await this.flush();
    const project = {
      ...(await deserializeProject(await readFile(row.asset_id))),
      id: row.id,
      name: row.name,
    };
    if (!isCurrent()) return;
    this.cloud = row;
    this.cloudByProject.set(project.id, row);
    this.markSaved(project);
    preview.reset();
    editor.open(project);
    const userId = account.user?.id;
    if (!userId) return;
    try {
      await setSetting(`project:${userId}:${project.id}`, row);
      await this.writeDraft(project);
    } catch (error) {
      reportError(error, 'Local draft');
    }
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

  async openById(id: Id, isCurrent: () => boolean) {
    const userId = account.user?.id;
    if (!userId) return;
    const lastId = await getSetting<Id>(`open:${userId}`);
    const lastRow = lastId && (await getSetting<CloudProject>(`project:${userId}:${lastId}`));
    const draftId = lastId && lastRow && lastRow.id === id ? lastId : id;
    const row = await getSetting<CloudProject>(`project:${userId}:${draftId}`);
    const draft = await loadLocalProject(`${userId}:${draftId}`);
    if (!isCurrent()) return;
    if (draft && (!row || draft.updatedAt > row.modified)) {
      const project = { ...draft, id: draftId };
      this.cloud = row ?? null;
      if (row) this.cloudByProject.set(draftId, row);
      preview.reset();
      editor.open(project);
      if (row) route.useSavedId(id, row.id);
      return;
    }
    await this.openCloud(await api<CloudProject>(`/projects/${row?.id ?? id}`), false, isCurrent);
    if (row && isCurrent()) route.useSavedId(id, row.id);
  }

  markSaved(project: Project) {
    this.lastSaved = project;
    this.autosave = 'saved';
  }
}

export const session = new Session();
