export const toolbarMarkup = `
<style>
:host {
  all: initial;
  position: fixed;
  top: max(48px, env(safe-area-inset-top));
  right: max(14px, env(safe-area-inset-right));
  z-index: 2147483647;
  max-width: calc(100vw - 16px);
  font: 13px/1.45 Arial, sans-serif;
  color: #17344e;
}
section {position: relative}
nav, .panel, .notice {
  background: #fff;
  border: 1px solid #bed0e3;
  border-radius: 9px;
  box-shadow: 0 3px 12px #17344e24;
}
nav {display: flex; align-items: center; gap: 4px; padding: 5px; white-space: nowrap}
b {padding: 0 4px; color: #214c79}
button {font: inherit; font-weight: 600; color: #214c79; background: #fff; border: 1px solid #c8d7e8; border-radius: 5px; min-height: 32px; padding: 4px 8px; cursor: pointer; white-space: nowrap}
button:hover:enabled {background: #eff5fb}
button:disabled {opacity: .54; cursor: default}
.primary {background: #245d9e; border-color: #245d9e; color: #fff}
.primary:hover:enabled {background: #194c85}
button:focus-visible {outline: 2px solid #235f9f; outline-offset: 2px}
#more {min-width: 32px; font-size: 16px}
.panel, .notice {position: absolute; top: calc(100% + 5px); right: 0; width: 250px; max-width: calc(100vw - 24px); box-sizing: border-box; padding: 10px 12px; overflow-wrap: anywhere}
.panel p {margin: 4px 0 8px}
.notice {pointer-events: none}
[hidden] {display: none !important}
@media (max-width: 1699px) { :host {top: max(116px, env(safe-area-inset-top))} }
@media (max-width: 480px) { :host {right: 8px; top: max(88px, env(safe-area-inset-top))} }
</style>
<section aria-label="Product Finder 상품 가져오기">
  <nav aria-label="상품 가져오기">
    <b title="Product Finder">PF</b>
    <button id="five" type="button">첫 5개 담기</button>
    <button class="primary" id="send" type="button" disabled>0개 가져오기</button>
    <button class="primary" id="retry" type="button" hidden>다시 보내기</button>
    <button id="more" type="button" title="더보기" aria-label="더보기" aria-expanded="false" aria-controls="panel">⋯</button>
  </nav>
  <div class="panel" id="panel" hidden>
    <strong id="count"></strong>
    <p>선택은 다른 페이지에서도 유지됩니다. 최대 50개까지 가져올 수 있습니다.</p>
    <button id="clear" type="button">전체 선택 해제</button>
    <p id="status"></p>
  </div>
  <div class="notice" id="notice" role="status" hidden></div>
</section>`;

