import { readFile } from 'node:fs/promises';
import { ICON_URLS } from './regions.mjs';

const loadJson = async name =>
  JSON.parse(await readFile(new URL(name, import.meta.url), 'utf8'));

export const heroes = await loadJson('./heroes.json');
export const items = await loadJson('./items-16.24.1.json');
export const spells = await loadJson('./spells-16.24.1.json');
export const runes = await loadJson('./runes-16.24.1.json');

export function stripHtml(input) {
  return String(input ?? '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function heroInfo(id) {
  const num = Number(id);
  const name = heroes[String(num)] || heroes[String(id)] || `英雄 ${id}`;
  return {
    id: Number.isFinite(num) ? num : id,
    name,
    icon: Number.isFinite(num) && num > 0 ? ICON_URLS.champion(num) : null,
  };
}

export function itemInfo(id) {
  const num = Number(id);
  if (!Number.isFinite(num) || num <= 0) {
    return { id: 0, name: '空位', icon: null, iconFallback: null };
  }
  const rawName = items[String(num)];
  return {
    id: num,
    name: rawName ? stripHtml(rawName) : `装备 ${num}`,
    icon: ICON_URLS.item(num),
    iconFallback: ICON_URLS.itemFallback(num),
  };
}

export function spellInfo(id) {
  const num = Number(id);
  if (!Number.isFinite(num) || num <= 0) {
    return { id: 0, name: '未知', icon: null };
  }
  const entry = spells[String(num)];
  return {
    id: num,
    name: entry?.name || `技能 ${num}`,
    icon: ICON_URLS.spell(num),
  };
}

export function runeInfo(id) {
  const num = Number(id);
  if (!Number.isFinite(num) || num <= 0) {
    return { id: 0, name: '未知', tree: null, isKeystone: false, icon: null };
  }
  const entry = runes[String(num)];
  return {
    id: num,
    name: entry?.name || `符文 ${num}`,
    tree: entry?.tree || null,
    isKeystone: Boolean(entry?.isKeystone),
    icon: ICON_URLS.rune(num),
  };
}
