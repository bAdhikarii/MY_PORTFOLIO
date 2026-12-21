import { useLayoutEffect } from 'react';
import bodyHtml from './fab/body.html?raw';
import styleCss from './fab/style.css?raw';
import appJs from './fab/app.js?raw';
import nowrapCss from './fab/nowrap-style.css?raw';
import nowrapInlineJs from './fab/nowrap-inline.js?raw';

declare global {
  interface Window {
    __FAB_BOOTED__?: boolean;
  }
}

function injectScript(code: string) {
  const script = document.createElement('script');
  script.textContent = code;
  document.body.appendChild(script);
  script.remove();
}

export default function App() {
  useLayoutEffect(() => {
    if (window.__FAB_BOOTED__) return;
    window.__FAB_BOOTED__ = true;

    document.title = 'FABOTANIC — 草木・植物3D素材ジェネレーター';

    const siteStyle = document.createElement('style');
    siteStyle.id = 'fab-site-style';
    siteStyle.textContent = styleCss;
    document.head.appendChild(siteStyle);

    const noWrapStyle = document.createElement('style');
    noWrapStyle.id = 'fab-nowrap-style';
    noWrapStyle.textContent = nowrapCss;
    document.head.appendChild(noWrapStyle);

    const root = document.getElementById('root');
    if (root) root.innerHTML = bodyHtml;

    injectScript(appJs);
    injectScript(nowrapInlineJs);
  }, []);

  return null;
}
