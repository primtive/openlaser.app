<script lang="ts">
  import PageShell from './PageShell.svelte';
  import { tr } from '$lib/i18n';
</script>

<PageShell title={tr('Help', 'Справка')}>
  <h2>{tr('Design a card', 'Подготовка карточки')}</h2>
  <p>
    {tr(
      'Choose a card size and add text, shapes or an image. Use Line for outlines, Fill for hatched shapes and Image for photos.',
      'Выберите размер и добавьте текст, фигуры или изображение. Используйте контурный слой для линий, заливку для фигур со штриховкой и слой изображений для фотографий.',
    )}
  </p>
  <h2>{tr('Preview and print queue', 'Предпросмотр и очередь')}</h2>
  <p>
    {tr(
      'Turn on output for the layers you want to engrave, review the preview, and add the job to the queue. An operator starts each job at the laser.',
      'Включите вывод нужных слоёв, проверьте предпросмотр и добавьте задание в очередь. Каждое задание запускает оператор у гравера.',
    )}
  </p>
  <h2>{tr('Projects', 'Проекты')}</h2>
  <p>
    {tr(
      'Projects and versions are saved on the server. Open version history from the editor toolbar. Export and import .olaser files through the editor menu.',
      'Проекты и версии сохраняются на сервере. История доступна на панели редактора. Импорт и экспорт файлов .olaser находятся в меню редактора.',
    )}
  </p>
</PageShell>

<style>
  h2 {
    margin: 18px 0 6px;
  }
  p {
    color: var(--ol-text-2);
  }
</style>
