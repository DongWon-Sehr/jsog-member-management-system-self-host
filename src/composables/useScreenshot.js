import { nextTick, ref } from 'vue';

const SNAPDOM_URL = 'https://cdn.jsdelivr.net/npm/@zumer/snapdom@2.24.1/dist/snapdom.mjs';

// ESM import required: snapdom's classic build leaks globals that this bundle's mangler clobbers.
// new Function hides import() from Vite, whose preload wrapper's import.meta breaks under GAS
const dynamicImport = new Function('url', 'return import(url)');
let snapdomPromise = null;
const loadSnapdom = () => {
  snapdomPromise ||= dynamicImport(SNAPDOM_URL).then(m => m.snapdom);
  return snapdomPromise;
};

const nextFrame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
const loadImage = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

export const showToast = (text, ms = 2200) => {
  const el = document.createElement('div');
  el.textContent = text;
  el.className = 'toast';
  el.setAttribute('role', 'status');
  document.body.appendChild(el);
  setTimeout(() => { el.classList.add('is-leaving'); setTimeout(() => el.remove(), 200); }, ms);
};

const saveFile = (blob, filename) => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000); // iOS Safari still reads the URL after the click
};

// iPadOS says it is a Mac
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** Saves a PNG. iOS puts downloads in the Files app, so there it opens the share sheet, whose 이미지 저장 goes to Photos. */
export async function saveImage(blob, filename, savedText = '이미지를 저장했어요') {
  const files = [new File([blob], filename, { type: 'image/png' })];
  if (isIos() && navigator.canShare?.({ files })) {
    try {
      showToast('이미지 저장을 누르면 사진첩에 들어가요', 6000); // 공유 창은 아래쪽만 덮어 위에 보인다
      await navigator.share({ files });
      return;
    } catch (err) {
      if (err.name === 'AbortError') return; // closed the sheet
      console.error('Share failed, downloading instead:', err);
    }
  }
  saveFile(blob, filename);
  showToast(savedText);
}

/**
 * Captures DOM elements as a PNG and copies it to the clipboard (or downloads it).
 */
export function useScreenshot() {
  const isCapturing = ref(false);

  const SCALE = 2;
  const PAGE_BG = '#f2f2f7'; // style.css --canvas
  const SEGMENT_GAP = 24;
  const CAPTURE_WIDTH = 1280; // xl breakpoint = max-w-7xl: from here on the PC layout no longer changes with width
  // display:none 이어도 아이콘 글꼴은 그려진다. 이미지에서 뺄 것은 snapdom 에도 알린다
  // dpr 1: 화면 배율(아이폰 3배)까지 곱하면 iOS 캔버스 한도(1,677만 픽셀)를 넘는다
  const SHOT = { scale: SCALE, dpr: 1, embedFonts: true, iconFonts: [/phosphor/i], exclude: ['.no-capture', '.stepper .picker > i'], excludeMode: 'remove' };
  // At fractional browser zoom the SVG clone rasterizes text wider and re-wraps lines
  const NO_WRAP_CSS = '.capturing, .capturing * { flex-wrap: nowrap !important; white-space: nowrap !important; }';

  // Stitch the per-segment canvases vertically onto one canvas, as a PNG blob.
  const composite = (canvases) => {
    const gap = SEGMENT_GAP * SCALE;
    const width = Math.max(...canvases.map(c => c.width));
    const height = canvases.reduce((sum, c) => sum + c.height, 0) + gap * (canvases.length - 1);
    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    const ctx = out.getContext('2d');
    ctx.fillStyle = PAGE_BG;
    ctx.fillRect(0, 0, width, height);
    let y = 0;
    for (const c of canvases) {
      ctx.drawImage(c, 0, y);
      y += c.height + gap;
    }
    return new Promise(resolve => out.toBlob(resolve, 'image/png'));
  };

  // Capture the live elements as they sit on the page (used on PC-width screens).
  const captureInPlace = async (targets, snapdom) => {
    const noWrapLock = document.createElement('style');
    noWrapLock.textContent = NO_WRAP_CSS;
    document.head.appendChild(noWrapLock);
    targets.forEach(t => t.element.classList.add('capturing'));
    try {
      const canvases = [];
      for (const t of targets) {
        const result = await snapdom(t.element, { backgroundColor: t.bg || PAGE_BG, ...SHOT });
        canvases.push(await result.toCanvas());
      }
      return composite(canvases);
    } finally {
      targets.forEach(t => t.element.classList.remove('capturing'));
      noWrapLock.remove();
    }
  };

  // snapdom must run inside the iframe: called from the parent it reads the wrong window's
  // computed styles and captures blank. This module snapshots each .capturing clone in-frame.
  const IFRAME_SNAPSHOT = `
    import { snapdom } from '${SNAPDOM_URL}';
    (async () => {
      try {
        const urls = [];
        for (const el of document.querySelectorAll('.capturing')) {
          const r = await snapdom(el, { backgroundColor: el.dataset.bg || '${PAGE_BG}', scale: ${SCALE}, dpr: 1, embedFonts: true, iconFonts: [/phosphor/i], exclude: ${JSON.stringify(SHOT.exclude)}, excludeMode: 'remove' });
          urls.push((await r.toCanvas()).toDataURL('image/png'));
        }
        window.__resolveCaps(urls);
      } catch (e) { window.__rejectCaps(String((e && e.message) || e)); }
    })();
  `;

  // The live chart redrawn at the size of its box in the PC layout.
  const chartImage = (canvas, box) => {
    const chart = window.Chart?.getChart(canvas);
    if (!chart) return canvas.toDataURL('image/png');
    const { type, data, options } = chart.config;
    const pc = document.createElement('canvas');
    pc.width = box.clientWidth;
    pc.height = box.clientHeight;
    const copy = new window.Chart(pc, {
      type,
      data: { labels: [...data.labels], datasets: data.datasets.map(d => ({ ...d, data: [...d.data] })) },
      options: { ...options, responsive: false, animation: false, devicePixelRatio: SCALE },
    });
    try { return copy.toBase64Image(); } finally { copy.destroy(); }
  };

  // Render clones in an invisible iframe sized to PC width so Tailwind's md:/lg: media queries
  // fire (they key off the iframe's own viewport), then snapshot the PC layout from inside it.
  // Canvases don't survive copying, so each is swapped for an <img> of the chart redrawn at PC size.
  const capturePcView = async (targets) => {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    // Safari runs an off-screen iframe's animation frames once every 10 s, so it sits transparent on the screen instead
    iframe.style.cssText = `position:fixed;left:0;top:0;opacity:0;pointer-events:none;width:${CAPTURE_WIDTH}px;height:10px;border:0`;
    document.body.appendChild(iframe);
    try {
      const idoc = iframe.contentDocument;
      // about:blank is quirks mode, which shifts line heights and icons
      idoc.open();
      idoc.write('<!DOCTYPE html><html><head></head><body></body></html>');
      idoc.close();
      // The Tailwind Play CDN injects a <style> with every used class incl. its media-query
      // variants; cloning head styles/links carries the PC rules and (cross-origin) fonts.
      document.querySelectorAll('style, link[rel="stylesheet"]').forEach(n => idoc.head.appendChild(n.cloneNode(true)));
      // The CDN may fill its <style> via CSSOM insertRule, leaving textContent empty so the
      // clone above is blank; rebuild those same-origin sheets from their parsed rules.
      for (const sheet of document.styleSheets) {
        const owner = sheet.ownerNode;
        if (!owner || owner.tagName !== 'STYLE' || owner.textContent.trim()) continue;
        let css = '';
        try { for (const rule of sheet.cssRules) css += rule.cssText + '\n'; } catch { continue; }
        if (css) { const s = idoc.createElement('style'); s.textContent = css; idoc.head.appendChild(s); }
      }
      const noWrap = idoc.createElement('style');
      noWrap.textContent = NO_WRAP_CSS;
      idoc.head.appendChild(noWrap);
      idoc.body.style.cssText = `margin:0;width:${CAPTURE_WIDTH}px;background:${PAGE_BG}`;

      const charts = [];
      targets.forEach(t => {
        // importNode, not cloneNode: nodes must belong to the iframe or snapdom's instanceof checks miss inputs
        const clone = idoc.importNode(t.element, true);
        const origCanvases = t.element.querySelectorAll('canvas');
        clone.querySelectorAll('canvas').forEach((cc, i) => {
          const img = idoc.createElement('img');
          img.style.display = 'none'; // must not stretch its box before the box is measured
          cc.replaceWith(img);
          if (origCanvases[i].width) charts.push({ canvas: origCanvases[i], img });
        });
        clone.removeAttribute('id');
        clone.classList.add('capturing');
        if (t.bg) clone.dataset.bg = t.bg;
        // The parent's own classes carry the page margins and max width
        const parent = idoc.importNode(t.element.parentElement, false);
        parent.appendChild(clone);
        idoc.body.appendChild(parent);
      });

      // 모양이 모두 style.css 에 있다: 새 iframe 이 스타일 파일을 다 읽기 전에 찍으면 깨진다
      await Promise.all([...idoc.querySelectorAll('link')].map((l) => l.sheet || new Promise((r) => { l.onload = l.onerror = r; })));
      await nextFrame();
      if (idoc.fonts && idoc.fonts.ready) await idoc.fonts.ready.catch(() => {});
      for (const { canvas, img } of charts) {
        const box = img.parentElement;
        const { clientWidth, clientHeight } = box;
        img.src = chartImage(canvas, box);
        img.style.cssText = `display:block;max-width:none;width:${clientWidth}px;height:${clientHeight}px`;
      }
      await Promise.all(charts.map(({ img }) => img.decode()));

      const win = iframe.contentWindow;
      const dataUrls = await new Promise((resolve, reject) => {
        win.__resolveCaps = resolve;
        win.__rejectCaps = reject;
        const timer = setTimeout(() => reject(new Error('iframe snapshot timed out')), 15000);
        const wrap = (fn) => (v) => { clearTimeout(timer); fn(v); };
        win.__resolveCaps = wrap(resolve);
        win.__rejectCaps = wrap(reject);
        const s = idoc.createElement('script');
        s.type = 'module';
        s.textContent = IFRAME_SNAPSHOT;
        idoc.head.appendChild(s);
      });

      const canvases = [];
      for (const url of dataUrls) {
        const img = await loadImage(url);
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        c.getContext('2d').drawImage(img, 0, 0);
        canvases.push(c);
      }
      return composite(canvases);
    } finally {
      iframe.remove();
    }
  };

  const renderImage = async (targets) => {
    await nextTick(); // let views re-render for capture (e.g. expanded dashboard rankings)
    const snapdom = await loadSnapdom();
    let blob = null;
    if (window.innerWidth < CAPTURE_WIDTH) {
      blob = await capturePcView(targets).catch(err => {
        console.error('PC-view capture failed, using in-place:', err);
        return null;
      });
    }
    if (!blob) blob = await captureInPlace(targets, snapdom);
    if (!blob) throw new Error('Failed to render capture image.');
    return blob;
  };

  /**
   * Captures the segments into one PNG and copies it to the clipboard.
   * Falls back to a file download when clipboard image writes are blocked.
   * @param {Array<{id: string, bg?: string}>} segments - elements top to bottom
   * @param {string} filename - download filename (.png)
   */
  const captureElement = async (segments, filename) => {
    const targets = segments
      .map(s => ({ ...s, element: document.getElementById(s.id) }))
      .filter(s => s.element);
    if (targets.length === 0 || isCapturing.value) return;
    isCapturing.value = true;
    try {
      const image = renderImage(targets);
      try {
        // Safari allows the clipboard only during the tap, so ask now and hand over the image when it is ready
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': image })]);
        showToast('이미지를 클립보드에 복사했어요');
      } catch (clipboardErr) {
        console.error('Clipboard write failed:', clipboardErr);
        await saveImage(await image, filename, '클립보드 복사가 막혀 이미지로 저장했어요');
      }
    } catch (err) {
      console.error('Screenshot failed:', err);
      showToast('이미지 복사에 실패했어요');
    } finally {
      isCapturing.value = false;
    }
  };

  return { captureElement, isCapturing };
}
