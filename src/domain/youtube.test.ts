import { describe, expect, it } from 'vitest';
import { youtubeIdFrom } from './youtube';

describe('links do YouTube', () => {
  it('extrai o id dos formatos comuns', () => {
    for (const u of ['https://www.youtube.com/watch?v=abcdefghijk&t=10', 'https://youtu.be/abcdefghijk', 'https://m.youtube.com/watch?v=abcdefghijk', 'https://www.youtube.com/embed/abcdefghijk', 'https://youtube.com/shorts/abcdefghijk'])
      expect(youtubeIdFrom(u)).toBe('abcdefghijk');
  });
  it('recusa outros sites, ids malformados e esquemas perigosos', () => {
    for (const u of ['https://vimeo.com/123', 'https://evil.com/watch?v=abcdefghijk', 'https://youtube.com.evil.com/watch?v=abcdefghijk', 'https://youtu.be/curto', 'javascript:alert(1)', 'não é url'])
      expect(youtubeIdFrom(u)).toBeNull();
  });
});
