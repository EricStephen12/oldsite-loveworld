/**
 * lyrics-cleaner.ts
 * 
 * Comprehensive utilities to sanitize, normalize, and strip unwanted HTML/styling
 * from song lyrics copied from external sources (Google Docs, Word, Genius, websites).
 * 
 * Ensures lyrics adapt dynamically to any theme (Light admin, Cast Mode, Dark modes)
 * without hardcoded colors (black/white), backgrounds, external font families, or sizes.
 */

/**
 * Checks if a string contains any HTML tags
 */
export const containsHtml = (str: string): boolean => {
  return /<[a-z][\s\S]*>/i.test(str);
};

/**
 * Checks if text is likely a section header (e.g., "[Chorus]", "VERSE 1:", "BRIDGE", "All:")
 */
const isSectionHeader = (text: string): boolean => {
  const trimmed = text.trim();
  if (!trimmed) return false;
  // Match things like [Chorus], (Verse 1), Verse 1:, CHORUS:, Chorus, Bridge, Intro, Outro, Hook, Refrain, All:, Lead:, Choir:
  const headerPattern = /^(?:\[|\()? *(?:verse(?:\s*\d+)?|chorus(?:\s*\d+)?|bridge|intro|outro|hook|vamp|refrain|interlude|solo|coda|pre-chorus|all|lead|choir|soprano|alto|tenor|bass) *(?:\d+)? *(?:\]|\))? *[:\-]?$/i;
  if (headerPattern.test(trimmed)) return true;
  // Match ALL-CAPS short labels up to 25 chars e.g. "CHORUS 1", "VERSE 2", "ALL"
  if (/^[A-Z0-9\s:_\-[\]()]{2,25}$/.test(trimmed) && trimmed.length <= 25 && !trimmed.includes('.')) {
    const lower = trimmed.toLowerCase();
    if (
      lower.includes('verse') ||
      lower.includes('chorus') ||
      lower.includes('bridge') ||
      lower.includes('intro') ||
      lower.includes('outro') ||
      lower.includes('hook') ||
      lower.includes('vamp') ||
      lower.includes('all:') ||
      lower.includes('lead:')
    ) {
      return true;
    }
  }
  return false;
};

/**
 * Strips all external styling, classes, IDs, colors, backgrounds, and unwanted tags from HTML.
 * Preserves ONLY semantic structure: <p>, <br>, <b>, <strong>, <i>, <em>, <u>.
 */
export const sanitizeLyricsHtml = (input: string): string => {
  if (!input) return '';

  // Server-side fallback (regex-based)
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return input
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<o:p>[\s\S]*?<\/o:p>/gi, '')
      .replace(/\s*(?:style|class|id|color|bgcolor|face|size|align|dir)=["'][^"']*["']/gi, '')
      .replace(/<(?!p|\/p|br|b|\/b|strong|\/strong|i|\/i|em|\/em|u|\/u)[^>]+>/gi, '')
      .trim();
  }

  try {
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = input;

    // 1. Remove dangerous or non-content tags completely
    const removeSelectors = ['script', 'style', 'link', 'meta', 'xml', 'noscript', 'iframe'];
    removeSelectors.forEach(sel => {
      const els = tempDiv.querySelectorAll(sel);
      els.forEach(el => el.remove());
    });

    // 2. Remove all comments
    const removeComments = (node: Node) => {
      for (let i = node.childNodes.length - 1; i >= 0; i--) {
        const child = node.childNodes[i];
        if (child.nodeType === Node.COMMENT_NODE) {
          node.removeChild(child);
        } else if (child.nodeType === Node.ELEMENT_NODE) {
          removeComments(child);
        }
      }
    };
    removeComments(tempDiv);

    // 3. Clean and normalize nodes recursively
    const cleanElement = (node: Node): Node | null => {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent || '';
        return document.createTextNode(text);
      }

      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as HTMLElement;
        const tag = el.tagName.toLowerCase();

        // Detect if this element had bold / italic styling applied via CSS
        const rawStyle = (el.getAttribute('style') || '').toLowerCase();
        const hasBoldStyle =
          rawStyle.includes('font-weight:bold') ||
          rawStyle.includes('font-weight: bold') ||
          /font-weight:\s*[6-9]00/.test(rawStyle);
        const hasItalicStyle =
          rawStyle.includes('font-style:italic') ||
          rawStyle.includes('font-style: italic');
        const hasUnderlineStyle =
          rawStyle.includes('text-decoration:underline') ||
          rawStyle.includes('text-decoration: underline');

        // Check semantic type
        const isBoldTag = tag === 'b' || tag === 'strong' || hasBoldStyle;
        const isItalicTag = tag === 'i' || tag === 'em' || hasItalicStyle;
        const isUnderlineTag = tag === 'u' || hasUnderlineStyle;
        const isHeading = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(tag);
        const isBlock = ['p', 'div', 'li', 'blockquote', 'article', 'section'].includes(tag);
        const isBr = tag === 'br';

        // Process children
        const cleanedChildren: Node[] = [];
        Array.from(el.childNodes).forEach(child => {
          const cleanedChild = cleanElement(child);
          if (cleanedChild) cleanedChildren.push(cleanedChild);
        });

        // If it's a break
        if (isBr) {
          return document.createElement('br');
        }

        // Helper to wrap nodes in bold/italic if needed
        const wrapFormatting = (innerNodes: Node[]): Node[] => {
          let current = innerNodes;
          if (isUnderlineTag) {
            const u = document.createElement('u');
            current.forEach(c => u.appendChild(c));
            current = [u];
          }
          if (isItalicTag) {
            const i = document.createElement('i');
            current.forEach(c => i.appendChild(c));
            current = [i];
          }
          if (isBoldTag || isHeading) {
            const b = document.createElement('b');
            current.forEach(c => b.appendChild(c));
            current = [b];
          }
          return current;
        };

        // If it's a block or heading -> turn into clean <p>
        if (isBlock || isHeading) {
          const p = document.createElement('p');
          const formatted = wrapFormatting(cleanedChildren);
          formatted.forEach(c => p.appendChild(c));
          return p;
        }

        // If it's pure formatting tag (b, strong, i, em, u)
        if (isBoldTag || isItalicTag || isUnderlineTag) {
          const formatted = wrapFormatting(cleanedChildren);
          if (formatted.length === 1) return formatted[0];
          const frag = document.createDocumentFragment();
          formatted.forEach(c => frag.appendChild(c));
          return frag;
        }

        // For any other container (span, font, table, center, etc.)
        // Discard the wrapper tag, but preserve formatting and children
        const frag = document.createDocumentFragment();
        cleanedChildren.forEach(c => frag.appendChild(c));
        return frag;
      }

      return null;
    };

    // Process top-level nodes of tempDiv
    const cleanedRoot = document.createElement('div');
    Array.from(tempDiv.childNodes).forEach(child => {
      const cleaned = cleanElement(child);
      if (cleaned) cleanedRoot.appendChild(cleaned);
    });

    // 4. Flatten and normalize paragraph structures:
    // If top level has no <p> tags but has content/text/breaks, wrap in <p>
    const resultDiv = document.createElement('div');
    let currentParagraph: HTMLElement | null = null;

    const finalizeCurrentPara = () => {
      if (currentParagraph) {
        // If the paragraph only contains empty whitespace or nothing, discard unless purposeful
        const text = (currentParagraph.textContent || '').replace(/\u00a0/g, '').trim();
        const hasBr = currentParagraph.querySelector('br');
        if (text || hasBr) {
          resultDiv.appendChild(currentParagraph);
        }
        currentParagraph = null;
      }
    };

    Array.from(cleanedRoot.childNodes).forEach(node => {
      if (node.nodeType === Node.ELEMENT_NODE && (node as HTMLElement).tagName === 'P') {
        finalizeCurrentPara();
        const p = node as HTMLElement;
        const text = (p.textContent || '').replace(/\u00a0/g, '').trim();
        const hasBr = p.querySelector('br');
        if (text || hasBr) {
          resultDiv.appendChild(p);
        }
      } else {
        if (!currentParagraph) {
          currentParagraph = document.createElement('p');
        }
        currentParagraph.appendChild(node.cloneNode(true));
      }
    });
    finalizeCurrentPara();

    // 5. If resultDiv is empty, return trimmed text
    const finalHtml = resultDiv.innerHTML.trim();
    return finalHtml || tempDiv.textContent?.trim() || '';
  } catch (err) {
    console.error('Error sanitizing lyrics HTML:', err);
    return input.replace(/<[^>]*>/g, '').trim();
  }
};

/**
 * Converts plain text into clean HTML paragraphs with section headers bolded.
 */
export const cleanLyricsPlainText = (text: string): string => {
  if (!text) return '';

  // Split by double newlines or single newlines
  const lines = text.split(/\r?\n/);
  const paragraphs: string[] = [];
  let currentGroup: string[] = [];

  const flushGroup = () => {
    if (currentGroup.length > 0) {
      paragraphs.push(`<p>${currentGroup.join('<br>')}</p>`);
      currentGroup = [];
    }
  };

  lines.forEach(line => {
    const trimmed = line.trim();
    if (!trimmed) {
      // Empty line means paragraph break
      flushGroup();
      return;
    }

    if (isSectionHeader(trimmed)) {
      flushGroup();
      // Section headers get their own paragraph with bold
      paragraphs.push(`<p><b>${trimmed}</b></p>`);
    } else {
      currentGroup.push(trimmed);
    }
  });

  flushGroup();
  return paragraphs.join('');
};

/**
 * Specifically cleans and normalizes lyrics for Cast Mode (`LyricsCastMode`).
 * Guarantees every lyric line or stanza is a clean <p> tag with NO external colors,
 * backgrounds, or styles, enabling reliable line-by-line highlight & dot navigation.
 */
export const normalizeLyricsForCast = (rawLyrics: string): string => {
  if (!rawLyrics) return '';

  const trimmed = rawLyrics.trim();
  if (!trimmed) return '';

  // If plain text (no HTML tags)
  if (!containsHtml(trimmed)) {
    return cleanLyricsPlainText(trimmed);
  }

  // If HTML, run full sanitizer to remove colors/backgrounds/styles
  const cleaned = sanitizeLyricsHtml(trimmed);

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return cleaned;
  }

  try {
    const temp = document.createElement('div');
    temp.innerHTML = cleaned;

    // Split any <p> that has multiple <br>-separated lines into individual <p> lines
    // This allows the Cast Mode dot navigator to map each line precisely
    const newDiv = document.createElement('div');
    const paras = Array.from(temp.querySelectorAll('p'));

    if (paras.length === 0) {
      // If no <p> was produced, fallback to plain text parsing
      return cleanLyricsPlainText(temp.textContent || trimmed);
    }

    paras.forEach(p => {
      const html = p.innerHTML;
      if (html.includes('<br>') || html.includes('<br/>') || html.includes('<br />')) {
        const parts = html.split(/<br\s*\/?>/i);
        parts.forEach(part => {
          const partTrimmed = part.replace(/\u00a0/g, ' ').trim();
          if (partTrimmed) {
            const newP = document.createElement('p');
            newP.innerHTML = partTrimmed;
            newDiv.appendChild(newP);
          }
        });
      } else {
        const text = (p.textContent || '').replace(/\u00a0/g, ' ').trim();
        if (text) {
          const newP = document.createElement('p');
          newP.innerHTML = p.innerHTML;
          newDiv.appendChild(newP);
        }
      }
    });

    return newDiv.innerHTML || cleaned;
  } catch (err) {
    console.error('Error normalizing cast lyrics:', err);
    return cleaned;
  }
};
