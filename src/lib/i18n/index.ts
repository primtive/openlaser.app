import { preferences } from '$app/state/preferences.svelte';
import { russian, english } from './messages';

export function tr(en: string, ru: string): string {
  return preferences.value.language === 'ru' ? ru : en;
}

export function t(message: string): string {
  if (preferences.value.language === 'en') {
    if (message.startsWith('Некорректное задание:'))
      return message.replace('Некорректное задание:', 'Invalid job:');
    if (message.startsWith('USB недоступен:')) return message.replace('USB недоступен:', 'USB unavailable:');
    return english[message] ?? message;
  }
  if (russian[message]) return russian[message];
  const pattern = russianPatterns.find(([regex]) => regex.test(message));
  return pattern ? message.replace(...pattern) : message;
}

export function date(value: string): string {
  return new Intl.DateTimeFormat(tr('en', 'ru'), {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

const russianPatterns: [RegExp, string][] = [
  [/^Incompatible objects on “(.+)” are skipped\.$/, 'Несовместимые объекты на слое «$1» пропущены.'],
  [
    /^"(.+)" has open paths, which a fill ignores\. Close them or move them to a line layer\.$/,
    'В объекте «$1» есть незамкнутые контуры. Замкните их или перенесите на контурный слой.',
  ],
  [
    /^"(.+)" is rotated\. Rotated images are not supported yet; reset its rotation to engrave it\.$/,
    'Верните исходный угол изображения «$1» перед гравировкой.',
  ],
  [
    /^The image for "(.+)" is missing, so it is left out of the job\.$/,
    'Изображение для объекта «$1» отсутствует. Объект пропущен.',
  ],
  [
    /^Some letters of "(.+)" could not be drawn and will not burn: (.+)\.$/,
    'Некоторые буквы в «$1» пропущены: $2.',
  ],
  [/^Text "(.+)" has letters no font could draw\..*$/, 'Для части букв в «$1» не найден шрифт.'],
  [/^Text "(.+)" has no outlines yet\..*$/, 'Контуры текста «$1» ещё готовятся. Проверьте загрузку шрифта.'],
  [/^Trace (\d+%)$/, 'Трассировка $1'],
  [/^Could not import (.+): (.+)$/, 'Не удалось импортировать $1: $2'],
  [/^Skipped: (.+)$/, 'Пропущено: $1'],
  [/^Could not read the image: (.+)$/, 'Не удалось прочитать изображение: $1'],
  [/^Trace failed: (.+)$/, 'Ошибка трассировки: $1'],
  [/^Could not read system fonts: (.+)$/, 'Не удалось прочитать системные шрифты: $1'],
  [/^Could not open the font: (.+)$/, 'Не удалось открыть шрифт: $1'],
  [/^Could not add (.+): (.+)$/, 'Не удалось добавить $1: $2'],
  [/^Added (.+)$/, 'Добавлено: $1'],
  [/^Traced (\d+) (?:shape|colors)$/, 'Трассировка готова. Слоёв: $1'],
];
