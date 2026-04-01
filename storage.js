const STORAGE_KEY = 'syncSettings';

const DEFAULT_SETTINGS = {
  timezones: [
    'America/New_York',
    'Europe/London',
    'Asia/Tokyo'
  ],
  use24HourFormat: false,
  theme: 'dark',
  scrubMode: false,
  viewMode: 'grid'
};

async function getSettings() {
  return new Promise((resolve) => {
    chrome.storage.local.get([STORAGE_KEY], (result) => {
      if (result[STORAGE_KEY] && Array.isArray(result[STORAGE_KEY].timezones)) {
        resolve(result[STORAGE_KEY]);
      } else {
        saveSettings(DEFAULT_SETTINGS);
        resolve(DEFAULT_SETTINGS);
      }
    });
  });
}

function saveSettings(settings) {
  return new Promise((resolve) => {
    chrome.storage.local.set({ [STORAGE_KEY]: settings }, () => {
      resolve();
    });
  });
}
