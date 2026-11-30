type Illustration = readonly [base: string, accent: string, silhouette: string, detail: string];

const rod = 'M8 53L51 8L55 8L18 52L13 58Z';
const reel = 'M22 37A7 7 0 1 0 36 37A7 7 0 1 0 22 37Z';
const illustrations: Record<string, Illustration> = {
  'straw-hat': ['#dba95f', '#a85244', 'M5 39Q7 33 17 32L21 19Q29 13 42 18L47 32Q62 34 59 42Q46 51 16 46Q7 45 5 39Z', 'M18 30Q33 34 46 28L47 34Q32 40 16 35Z'],
  'fishing-vest': ['#789576', '#496c52', 'M21 11L12 15L9 48Q17 55 55 48L52 15L43 11L32 24Z', 'M30 22H34V51H30ZM13 32H26V43H13ZM38 32H51V43H38Z'],
  'fiberglass-rod': ['#438a8f', '#8dabb7', rod, reel],
  'golden-rod': ['#bb8130', '#ebbc56', rod, reel],
  'gold-bobber': ['#d7a430', '#fff0b8', 'M30 7H34V14A18 18 0 1 1 30 14ZM30 49H34V56H30Z', 'M15 29A18 18 0 0 1 49 29Q32 37 15 29Z'],
  'umbrella': ['#6b98b0', '#6c5445', 'M5 33Q11 13 32 13Q53 13 59 33Q50 27 42 33Q32 27 23 33Q13 27 5 33Z', 'M30 33H34V47Q34 56 24 56Q15 56 15 48H20Q20 53 26 52Q30 51 30 47Z'],
  'fishing-chair': ['#8e634a', '#c99b69', 'M12 12H52V30H49V55H44V45H20V55H15V30H12Z', 'M15 14H49V25H15ZM17 35L45 32L54 42L20 48L10 42Z'],
  'tide-bucket-hat': ['#5d8aa9', '#d8c299', 'M7 42L17 33L22 19Q33 14 46 19L51 34L58 43Q44 50 22 46Z', 'M17 32Q34 27 50 30L52 35Q34 32 16 37Z'],
  'coral-beanie': ['#c97769', '#edcd9d', 'M12 40Q14 20 32 19Q51 20 53 40L52 48Q34 54 13 47Z', 'M25 15A7 7 0 1 0 39 15A7 7 0 1 0 25 15ZM14 41Q34 45 52 41L52 44Q34 48 14 44Z'],
  'buaya-cap': ['#628a6f', '#c6d8a8', 'M10 40Q11 20 31 20Q50 21 52 37Q62 43 51 48Q37 48 25 42Z', 'M19 21A6 6 0 1 0 31 21A6 6 0 1 0 19 21ZM35 22A6 6 0 1 0 47 22A6 6 0 1 0 35 22Z'],
};

const thumbnails = new Map<string, string>();

export function shopThumbnail(id: string): string | undefined {
  const cached = thumbnails.get(id);
  if (cached) return cached;
  if (!Object.hasOwn(illustrations, id)) return undefined;
  const [base, accent, silhouette, detail] = illustrations[id];
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d');
  if (!context) return undefined;
  context.scale(2, 2);
  context.fillStyle = base;
  context.fill(new Path2D(silhouette));
  context.fillStyle = accent;
  context.fill(new Path2D(detail));
  const url = canvas.toDataURL();
  thumbnails.set(id, url);
  return url;
}
