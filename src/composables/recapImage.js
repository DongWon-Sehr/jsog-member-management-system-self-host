// 돌아보기 요약 카드를 캔버스에 직접 그린다. 화면 캡처(useScreenshot)는 휴대폰에서 몇 초씩 걸려 쓰지 않는다.
// 화면의 카드(YearRecap.vue #recap-summary)를 바꾸면 여기도 맞춘다.
const FONT = "-apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', Pretendard, Roboto, 'Noto Sans KR', sans-serif";
const SCALE = 3;
const WIDTH = 440;
const CARD = { x: 28, y: 56, w: 384, pad: 20, radius: 24 };
const LABEL = '#e0e7ff';
const GOLD = '#fcd34d';

/** 띄어쓰기에서 줄을 바꾸고, 한 낱말이 한 줄보다 길면 글자에서 자른다. */
export function wrapText(text, width, measure) {
  const lines = [''];
  for (const word of String(text).split(/\s+/)) {
    const joined = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
    if (measure(joined) <= width) { lines[lines.length - 1] = joined; continue; }
    if (lines.at(-1)) lines.push('');
    for (const ch of word) {
      if (lines.at(-1) && measure(lines.at(-1) + ch) > width) lines.push('');
      lines[lines.length - 1] += ch;
    }
  }
  return lines;
}

/** rows = [이름, 값, 아랫줄 글(없어도 됨)]. icon = { char, font } 배경 무늬. PNG blob 을 돌려준다. */
export function drawRecapSummary({ period, title, count, rows, note, icon }) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const left = CARD.x + CARD.pad;
  const right = CARD.x + CARD.w - CARD.pad;
  const inner = right - left;
  const ops = [];
  let y = CARD.y + CARD.pad;

  const setFont = (size, weight) => { ctx.font = `${weight} ${size}px ${FONT}`; };
  const write = (text, x, lineY, size, weight, color, align = 'left') => ops.push(() => {
    setFont(size, weight);
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(text, x, lineY);
  });
  // 글 상자: 줄 높이의 가운데에 오게 쓰고 y 를 내린다
  const block = (text, { size, weight, color, line, width = inner, align = 'left' }) => {
    setFont(size, weight);
    for (const s of wrapText(text, width, (t) => ctx.measureText(t).width)) {
      write(s, align === 'right' ? right : left, y + line / 2 + size * 0.35, size, weight, color, align);
      y += line;
    }
  };
  const rule = (at) => ops.push(() => { ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.fillRect(left, at, inner, 1); });

  block(`주삼오공 · ${period}`, { size: 12, weight: 800, color: LABEL, line: 16 });
  y += 4;
  block(title, { size: 24, weight: 900, color: '#fff', line: 30 });
  y += 12;
  setFont(60, 900);
  const number = count.toLocaleString();
  const numberWidth = ctx.measureText(number).width;
  write(number, left, y + 51, 60, 900, GOLD);
  write('회 인증', left + numberWidth + 6, y + 51, 24, 900, GOLD);
  y += 76;

  for (const [label, value, detail] of rows) {
    rule(y);
    y += 9;
    setFont(14, 700);
    const labelWidth = ctx.measureText(label).width;
    const top = y;
    write(label, left, top + 12 + 14 * 0.35, 14, 700, LABEL);
    if (value) block(value, { size: 16, weight: 900, color: '#fff', line: 24, width: inner - labelWidth - 16, align: 'right' });
    else y += 24;
    if (detail) {
      y += 2;
      block(detail, { size: 14, weight: 700, color: '#fff', line: 19 });
    }
    y += 8;
  }
  if (note) {
    y += 4;
    block(note, { size: 12, weight: 700, color: LABEL, line: 16 });
  }

  const cardHeight = y + CARD.pad - 8 - CARD.y;
  const height = CARD.y * 2 + cardHeight;
  canvas.width = WIDTH * SCALE;
  canvas.height = height * SCALE;
  ctx.scale(SCALE, SCALE);

  const fillGradient = (colors, x1, y1) => {
    const g = ctx.createLinearGradient(x1 ? CARD.x : 0, x1 ? CARD.y : 0, x1, y1);
    colors.forEach((c, i) => g.addColorStop(i, c));
    ctx.fillStyle = g;
  };
  fillGradient(['#312e81', '#1e1b4b'], 0, height);
  ctx.fillRect(0, 0, WIDTH, height);
  if (icon) {
    ctx.save();
    ctx.translate(WIDTH - 92, height - 100);
    ctx.rotate((-12 * Math.PI) / 180);
    ctx.font = icon.font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillText(icon.char, 0, 0);
    ctx.restore();
  }
  fillGradient(['#4f46e5', '#3730a3'], CARD.x + CARD.w, CARD.y + cardHeight);
  ctx.beginPath();
  ctx.roundRect(CARD.x, CARD.y, CARD.w, cardHeight, CARD.radius);
  ctx.fill();
  ops.forEach((op) => op());
  // toBlob 은 크롬에서 화면이 한가할 때까지 1초쯤 미룬다
  return fetch(canvas.toDataURL('image/png')).then((r) => r.blob());
}
