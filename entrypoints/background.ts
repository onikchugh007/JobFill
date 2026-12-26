import { browser } from 'wxt/browser';

async function enableSidePanelOnActionClick(): Promise<void> {
  try {
    await browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  } catch {
    // Older Chromium versions may not support this; the panel can still be
    // opened from the browser's side panel menu.
  }
}

export default defineBackground(() => {
  void enableSidePanelOnActionClick();

  browser.runtime.onInstalled.addListener(() => {
    void enableSidePanelOnActionClick();
  });

  browser.runtime.onStartup?.addListener(() => {
    void enableSidePanelOnActionClick();
  });
});
