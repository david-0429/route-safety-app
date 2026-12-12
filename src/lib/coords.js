const COORD = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/;

/** "경도,위도" 문자열이면 좌표 객체, 아니면 null */
export function parseCoord(text) {
  const m = COORD.exec(text);
  return m ? { name: text.trim(), x: Number(m[1]), y: Number(m[2]) } : null;
}
