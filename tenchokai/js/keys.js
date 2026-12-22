// キー入力の読み取り。かな入力・日本語入力中でも、押した場所のキーとして扱う。
export function keyOf(ev) {
  const { key = '', code = '' } = ev;
  if (key.length === 1 && key >= ' ' && key <= '~') return key.toLowerCase();
  if (key.length !== 1 && !['Process', 'Unidentified', 'Dead'].includes(key)) return key;
  const m = /^(?:Key|Digit)(.)$/.exec(code);
  if (m) return m[1].toLowerCase();
  return code === 'Space' ? ' ' : key;
}
// ブラウザのショートカット（コピーやページ内検索など）と、変換中のキーはゲームでは使わない
export const isShortcut = (ev) => !!(ev.ctrlKey || ev.metaKey || ev.altKey || ev.isComposing);

// 文字を打つ欄ならすべて、音量バーやチェックボックスならその操作に使うキーだけを、欄にまかせる
export function typing(ev) {
  const { tagName, type } = ev.target;
  if (tagName === 'TEXTAREA') return true;
  if (tagName !== 'INPUT') return false;
  if (type === 'range') return /^(Arrow|Page|Home|End)/.test(ev.key);
  if (type === 'checkbox' || type === 'radio') return ev.key === ' ' || ev.key.startsWith('Arrow');
  return true;
}
