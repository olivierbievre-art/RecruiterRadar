// RecruiterRadar — Background Script (MV3)

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'saveJob') {
    chrome.storage.local.set({ pendingJob: request.data }, () => {
      if (chrome.runtime.lastError) {
        console.error('[RR] storage.set error:', chrome.runtime.lastError);
        sendResponse({ success: false, error: chrome.runtime.lastError.message });
      } else {
        console.log('[RR] job saved to storage:', request.data);
        sendResponse({ success: true });
      }
    });
    return true; // Keep message channel open for async response
  }
});
