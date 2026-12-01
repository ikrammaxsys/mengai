import type { Group } from 'three';
import type { ShopItem } from '../../shared/shop';
import { shopThumbnail } from './shopThumbnails';
import { WardrobePreview } from './wardrobePreview';

const iconPaths: Record<string, string> = {
  store: 'M3 9l2-5h14l2 5v2a3 3 0 0 1-5 2 3 3 0 0 1-4 0 3 3 0 0 1-4 0 3 3 0 0 1-5-2V9h18M5 14v6h14v-6M10 20v-5h4v5',
  sell: 'M2 15h4l3-2h4a2 2 0 0 1 0 4h-2m3 0 5-3a2 2 0 0 1 2 3l-6 4H8l-2-2H2m14-8a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  shop: 'M4 8h16l1 13H3L4 8Zm4 2V6a4 4 0 0 1 8 0v4',
  transport: 'M6 20a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm12 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM6 17l4-7h5l3 7m-8-7-2-2H5m10 2 2-4h3',
  wardrobe: 'm8 4-6 4 3 5 3-2v9h8v-9l3 2 3-5-6-4a4 4 0 0 1-8 0Z',
  history: 'M3 12a9 9 0 1 1 3 7m-3-7V5m0 7h7m2-5v5l4 2',
  coin: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm2-13h-3a2 2 0 0 0 0 4h2a2 2 0 0 1 0 4h-3m2-10v2m0 8v2',
  scrap: 'm12 3 2 3 4 1v4l3 3-3 3-1 4-5-1-5 1-1-4-3-3 3-3V7l4-1 2-3Z',
  lock: 'M6 10h12v10H6zM9 10V7a3 3 0 0 1 6 0v3m-3 4v2',
  close: 'm6 6 12 12M18 6 6 18',
  star: 'm12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z',
  check: 'm5 12 4 4L19 6',
};

export function shopIcon(name: string): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('shop-icon');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', iconPaths[name] ?? iconPaths.shop);
  svg.append(path);
  return svg;
}

export function shopButton(text: string, action: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = text;
  button.addEventListener('click', action);
  return button;
}

export function shopPrice(item: Pick<ShopItem, 'price' | 'scrap'>): string {
  return [`${item.price.toLocaleString()} coins`, item.scrap ? `${item.scrap.toLocaleString()} scrap` : ''].filter(Boolean).join(' · ');
}

export function shopSelect(label: string, options: readonly (readonly [string, string])[], value: string, change: (value: string) => void): HTMLSelectElement {
  const select = document.createElement('select');
  select.setAttribute('aria-label', label);
  for (const [key, name] of options) select.add(new Option(name, key));
  select.value = value;
  select.addEventListener('change', () => change(select.value));
  return select;
}

export function productCard(item: ShopItem, subtitle: string, status: string, selected: boolean, build: () => Group | null, choose: () => void): HTMLButtonElement {
  const card = shopButton('', choose);
  card.className = 'shop-product-card';
  card.dataset.product = item.id;
  card.setAttribute('aria-pressed', String(selected));
  const name = document.createElement('strong');
  name.textContent = item.name;
  const meta = document.createElement('span');
  meta.textContent = subtitle;
  const badge = document.createElement('span');
  badge.className = 'shop-product-status';
  if (status) badge.append(shopIcon(status === 'Locked' ? 'lock' : 'check'), status);
  card.append(shopThumbnail(item.id, build), name, meta, badge);
  return card;
}

const interactive = new WardrobePreview();
let activeKey = '';

export function clearShopPreview(): void {
  interactive.clear();
  activeKey = '';
}

export function showShopPreview(studio: HTMLElement, label: string, key: string, build: () => Group | null): void {
  if (key !== activeKey) {
    clearShopPreview();
    const model = build();
    if (model) {
      interactive.show(model);
      activeKey = key;
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 432;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', label);
  const context = canvas.getContext('2d');
  const draw = () => {
    const source = interactive.draw(canvas.width);
    if (!source || !context) return false;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(source, 0, 0);
    return true;
  };
  if (!draw()) {
    studio.textContent = '3D preview unavailable';
    return;
  }
  let dragX = 0;
  canvas.addEventListener('pointerdown', (event) => {
    dragX = event.clientX;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!canvas.hasPointerCapture(event.pointerId)) return;
    interactive.rotate((event.clientX - dragX) * 0.012);
    dragX = event.clientX;
    draw();
  });
  const controls = document.createElement('div');
  controls.className = 'shop-row-actions wardrobe-rotation';
  const actions = [
    ['↶', 'Rotate left', () => interactive.rotate(-Math.PI / 6)],
    ['↷', 'Rotate right', () => interactive.rotate(Math.PI / 6)],
    ['−', 'Zoom out', () => interactive.zoom(-0.1)],
    ['+', 'Zoom in', () => interactive.zoom(0.1)],
    ['Reset', 'Reset camera', () => interactive.reset()],
  ] as const;
  for (const [text, title, apply] of actions) {
    const button = shopButton(text, () => { apply(); draw(); });
    button.setAttribute('aria-label', title);
    controls.append(button);
  }
  studio.append(canvas, controls);
}
