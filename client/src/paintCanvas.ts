import * as THREE from 'three';

export type BrushType = 'round' | 'soft' | 'flat' | 'eraser';

export interface BrushConfig {
  type: BrushType;
  color: string;
  size: number;
}

export interface StrokePoint {
  x: number;
  y: number;
  timestamp: number;
}

export interface Stroke {
  id: string;
  brushType: BrushType;
  color: string;
  size: number;
  points: StrokePoint[];
  startTime: number;
}

export function drawStrokeSegment(
  ctx: CanvasRenderingContext2D,
  stroke: Pick<Stroke, 'brushType' | 'color' | 'size'>,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const distance = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.ceil(distance));

  ctx.save();
  ctx.globalAlpha = getOpacityForBrush(stroke.brushType);
  for (let i = 0; i <= steps; i++) {
    const amount = i / steps;
    drawBrushStamp(ctx, stroke, x0 + dx * amount, y0 + dy * amount);
  }
  ctx.restore();
}

function drawBrushStamp(
  ctx: CanvasRenderingContext2D,
  stroke: Pick<Stroke, 'brushType' | 'color' | 'size'>,
  x: number,
  y: number,
): void {
  const size = stroke.size;
  ctx.globalCompositeOperation = 'source-over';

  if (stroke.brushType === 'round') {
    ctx.fillStyle = stroke.color;
    ctx.beginPath();
    ctx.arc(x, y, size / 2, 0, Math.PI * 2);
    ctx.fill();
  } else if (stroke.brushType === 'soft') {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, size / 2);
    gradient.addColorStop(0, stroke.color);
    gradient.addColorStop(1, stroke.color + '00');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(x, y, size / 2, 0, Math.PI * 2);
    ctx.fill();
  } else if (stroke.brushType === 'eraser') {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, size / 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const halfSize = size / 2;
    ctx.fillStyle = stroke.color;
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillRect(x - halfSize * 0.9, y - halfSize * 0.7, size * 0.9, size * 0.7);
  }
}

function getOpacityForBrush(brushType: BrushType): number {
  switch (brushType) {
    case 'round': return 0.95;
    case 'soft': return 0.65;
    case 'flat': return 0.85;
    case 'eraser': return 1;
  }
}

/** Paints strokes onto a canvas texture using a soft brush technique. */
export class PaintCanvas {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private texture: THREE.CanvasTexture;
  private currentStroke: Stroke | null = null;
  private strokeHistory: Stroke[] = [];
  private maxHistorySize = 50;
  private textureDirty = false;
  private textureFrame = 0;

  constructor(
    public readonly width: number = 1024,
    public readonly height: number = 768,
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx = this.canvas.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';

    this.ctx.fillStyle = 'white';
    this.ctx.fillRect(0, 0, width, height);

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.flipY = true;
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.minFilter = THREE.LinearFilter;
  }

  get canvasTexture(): THREE.CanvasTexture {
    return this.texture;
  }

  beginStroke(id: string, brush: BrushConfig): void {
    this.currentStroke = {
      id,
      brushType: brush.type,
      color: brush.color,
      size: brush.size,
      points: [],
      startTime: Date.now(),
    };
  }

  addPoint(x: number, y: number): void {
    if (!this.currentStroke) return;
    const previous = this.currentStroke.points.at(-1);
    if (previous) {
      drawStrokeSegment(
        this.ctx,
        this.currentStroke,
        previous.x,
        previous.y,
        x,
        y,
      );
    } else {
      drawStrokeSegment(this.ctx, this.currentStroke, x, y, x, y);
    }
    this.currentStroke.points.push({ x, y, timestamp: Date.now() });
    this.markTextureDirty();
  }

  endStroke(): Stroke | null {
    const stroke = this.currentStroke;
    if (!stroke || stroke.points.length === 0) {
      this.currentStroke = null;
      return null;
    }

    if (stroke.points.length === 1) {
      drawStrokeSegment(this.ctx, stroke, stroke.points[0].x, stroke.points[0].y, stroke.points[0].x, stroke.points[0].y);
    }
    this.strokeHistory.push(stroke);
    if (this.strokeHistory.length > this.maxHistorySize) {
      this.strokeHistory.shift();
    }

    this.currentStroke = null;
    this.markTextureDirty();
    return stroke;
  }

  private rasterizeStroke(stroke: Stroke): void {
    if (stroke.points.length === 0) return;
    const points = stroke.points;
    if (points.length === 1) {
      drawStrokeSegment(this.ctx, stroke, points[0].x, points[0].y, points[0].x, points[0].y);
      return;
    }
    for (let i = 1; i < points.length; i++) {
      drawStrokeSegment(this.ctx, stroke, points[i - 1].x, points[i - 1].y, points[i].x, points[i].y);
    }
  }

  replayStroke(stroke: Stroke): void {
    const existing = this.strokeHistory.find((item) => item.id === stroke.id);
    if (!existing) {
      this.rasterizeStroke(stroke);
      this.strokeHistory.push(stroke);
      if (this.strokeHistory.length > this.maxHistorySize) this.strokeHistory.shift();
      this.markTextureDirty();
      return;
    }
    if (stroke.points.length <= existing.points.length) return;
    const startIndex = existing.points.length - 1;
    const from = existing.points.at(-1);
    for (let i = Math.max(1, startIndex + 1); i < stroke.points.length; i++) {
      const point = stroke.points[i];
      if (from) drawStrokeSegment(this.ctx, existing, from.x, from.y, point.x, point.y);
    }
    existing.points = stroke.points;
    this.markTextureDirty();
  }

  reconcileStrokes(strokes: Stroke[]): void {
    for (const stroke of strokes) this.replayStroke(stroke);
    const incomingIds = new Set(strokes.map((stroke) => stroke.id));
    const filtered = this.strokeHistory.filter((stroke) => incomingIds.has(stroke.id));
    if (filtered.length === this.strokeHistory.length) return;
    this.strokeHistory = filtered;
    this.redrawFromHistory();
  }

  undo(): boolean {
    if (this.strokeHistory.length === 0) return false;
    this.strokeHistory.pop();
    this.redrawFromHistory();
    return true;
  }

  private redrawFromHistory(): void {
    this.ctx.fillStyle = 'white';
    this.ctx.fillRect(0, 0, this.width, this.height);
    for (const stroke of this.strokeHistory) {
      this.rasterizeStroke(stroke);
    }
    this.markTextureDirty();
  }

  clear(): void {
    this.ctx.fillStyle = 'white';
    this.ctx.fillRect(0, 0, this.width, this.height);
    this.strokeHistory = [];
    this.markTextureDirty();
  }

  private markTextureDirty(): void {
    if (this.textureDirty) return;
    this.textureDirty = true;
    this.textureFrame = window.requestAnimationFrame(() => {
      this.texture.needsUpdate = true;
      this.textureDirty = false;
      this.textureFrame = 0;
    });
  }

  getImage(): string {
    return this.canvas.toDataURL('image/png');
  }

  getStrokes(): Stroke[] {
    return [...this.strokeHistory];
  }

  dispose(): void {
    if (this.textureFrame) window.cancelAnimationFrame(this.textureFrame);
    this.texture.dispose();
  }
}
