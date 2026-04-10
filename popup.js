const DateTime = luxon.DateTime;

let settings = {};

// Internal variables for scrubbing logic
let relativeOffsetSeconds = 0; // The difference in seconds between real-time and scrubber-time
let currentRealTime = DateTime.now(); // Updated whenever we hit Reset or initialized
let isPickerOpen = false; // Tracks custom calendar toggle state

// Timer reference for the live ticking clock
let clockTimer = null;
let draggedItem = null; // Track drag state
let allTimezoneOptions = []; 

// Custom Sky Gradients based on the provided reference image
const skyGradients = [
  { time: 0,  top: [10, 16, 52],     bottom: [38, 70, 166] },    // Night
  { time: 5,  top: [10, 16, 52],     bottom: [38, 70, 166] },    // Night (pre-dawn)
  { time: 7,  top: [92, 107, 247],   bottom: [255, 203, 143] },  // Morning
  { time: 12, top: [35, 137, 218],   bottom: [165, 235, 230] },  // Noon
  { time: 18, top: [206, 41, 88],    bottom: [255, 178, 42] },   // Sunset
  { time: 20, top: [10, 16, 52],     bottom: [38, 70, 166] },    // Nightfall
  { time: 24, top: [10, 16, 52],     bottom: [38, 70, 166] }     // Night wrap
];

function interpolateColor(color1, color2, factor) {
  const result = color1.slice();
  for (let i = 0; i < 3; i++) {
    result[i] = Math.round(result[i] + factor * (color2[i] - color1[i]));
  }
  return result;
}

function getGradientForTime(hourDecimal) {
  let startNode = skyGradients[0];
  let endNode = skyGradients[1];
  
  for (let i = 0; i < skyGradients.length - 1; i++) {
    if (hourDecimal >= skyGradients[i].time && hourDecimal <= skyGradients[i+1].time) {
      startNode = skyGradients[i];
      endNode = skyGradients[i+1];
      break;
    }
  }
  
  const range = endNode.time - startNode.time;
  const factor = range === 0 ? 0 : (hourDecimal - startNode.time) / range;
  
  const topColor = interpolateColor(startNode.top, endNode.top, factor);
  const bottomColor = interpolateColor(startNode.bottom, endNode.bottom, factor);
  
  return `linear-gradient(to bottom, rgb(${topColor.join(',')}) 0%, rgb(${bottomColor.join(',')}) 100%)`;
}

// DOM Elements
const primaryTimeInput = document.getElementById('primary-time');
const customCalIcon = document.getElementById('custom-cal-icon');
const unixTimestampEl = document.getElementById('unix-timestamp');
const unixCopyBtn = document.getElementById('unix-copy-btn');
const resetBtn = document.getElementById('reset-btn');
const pinBtn = document.getElementById('pin-btn');
const themeBtn = document.getElementById('theme-btn');
const viewToggleBtn = document.getElementById('view-toggle-btn');
const formatToggleCb = document.getElementById('format-toggle-cb');
const scrubbToggleCb = document.getElementById('scrubb-toggle-cb');
const hourSlider = document.getElementById('hour-slider');
// Dropdown elements
const tzSearch = document.getElementById('tz-search');
const customDropdown = document.getElementById('custom-dropdown');
const addTzBtn = document.getElementById('add-tz-btn');
const timezoneListContainer = document.getElementById('timezone-list');

if (unixTimestampEl) {
  // Select all instantly on focus to make pasting fluid
  unixTimestampEl.addEventListener('focus', (e) => e.target.select());

  if (unixCopyBtn) {
    unixCopyBtn.addEventListener('click', async () => {
      const val = unixTimestampEl.value;
      if (val) {
        try { await navigator.clipboard.writeText(val); } catch(err) {}
        
        const originalIcon = unixCopyBtn.innerHTML;
        unixCopyBtn.innerHTML = '<span style="color:var(--text-primary); font-size:12px; font-weight:700;">✓</span>';
        unixTimestampEl.style.color = 'var(--text-primary)';
        
        setTimeout(() => {
          unixCopyBtn.innerHTML = originalIcon;
          unixTimestampEl.style.color = 'var(--accent)';
        }, 3000); // 3 second delay
      }
    });
  }

  // Handle manual edits/pastes instantly
  unixTimestampEl.addEventListener('input', (e) => {
    if (e.target.value === 'Copied!') return;

    // They just pasted or typed a unix timestamp (in seconds or milliseconds)
    const rawVal = parseInt(e.target.value.trim(), 10);
    if (!isNaN(rawVal)) {
      const isSeconds = rawVal < 100000000000;
      const ms = isSeconds ? rawVal * 1000 : rawVal;
      
      const newScrubberDate = DateTime.fromMillis(ms);
      if (newScrubberDate.isValid) {
        // Auto-enable scrub mode!
        if (!settings.scrubMode) {
          settings.scrubMode = true;
          scrubbToggleCb.checked = true;
          saveSettings(settings);
        }
        
        // Update the relative offset based on new Scrubber Date!
        const diff = newScrubberDate.diff(currentRealTime.setZone('local'), 'seconds').seconds;
        relativeOffsetSeconds = diff;
        
        updateScrubberInput();
        renderTimezones();
      }
    }
  });
}

// We use Intl API just to generate a list of standard IANA timezones
const commonTimezones = Intl.supportedValuesOf('timeZone');

// Pre-packaged smart aliases so users can type "PST" or "UTC-7"
const commonAliases = [
  { value: 'America/New_York', label: 'EST / EDT (US Eastern)' },
  { value: 'America/Chicago', label: 'CST / CDT (US Central)' },
  { value: 'America/Denver', label: 'MST / MDT (US Mountain)' },
  { value: 'America/Phoenix', label: 'MST (US Mountain - Arizona no DST)' },
  { value: 'America/Los_Angeles', label: 'PST / PDT (US Pacific)' },
  { value: 'America/Anchorage', label: 'AKST / AKDT (Alaska)' },
  { value: 'Pacific/Honolulu', label: 'HST (Hawaii no DST)' },
  { value: 'Europe/London', label: 'GMT / BST (UK)' },
  { value: 'Europe/Paris', label: 'CET / CEST (Central Europe)' },
  { value: 'Asia/Kolkata', label: 'IST (India Standard Time)' },
  { value: 'Asia/Tokyo', label: 'JST (Japan)' },
  { value: 'Australia/Sydney', label: 'AEST / AEDT (Eastern Australia)' }
];

for (let i = -12; i <= 14; i++) {
  if (i === 0) continue;
  const sign = i > 0 ? '+' : '';
  commonAliases.push({ value: `UTC${sign}${i}`, label: `UTC${sign}${i} (Fixed Offset)` });
}

// Initialize the application
async function init() {
  settings = await getSettings();
  
  formatToggleCb.checked = settings.use24HourFormat;
  scrubbToggleCb.checked = !!settings.scrubMode;
  document.body.classList.toggle('light-mode', settings.theme === 'light');
  themeBtn.textContent = settings.theme === 'light' ? '🌙' : '☀️';
  
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get('mode') === 'pinned') {
    document.body.classList.add('pinned-mode');
  }
  
  if (settings.viewMode === 'list') {
    timezoneListContainer.classList.add('list-mode');
    viewToggleBtn.textContent = '⊞';
  } else {
    viewToggleBtn.textContent = '☰';
  }
  
  // Prepare datalist options in memory (don't inject to block click-open)
  commonAliases.forEach(alias => allTimezoneOptions.push({ value: alias.value, searchStr: alias.label.toLowerCase() + ' ' + alias.value.toLowerCase(), display: alias.label }));
  Intl.supportedValuesOf('timeZone').forEach(tz => allTimezoneOptions.push({ value: tz, searchStr: tz.toLowerCase(), display: tz }));

  // Attach Listeners
  resetBtn.addEventListener('click', handleReset);
  pinBtn.addEventListener('click', handlePin);
  themeBtn.addEventListener('click', handleThemeToggle);
  viewToggleBtn.addEventListener('click', handleViewToggle);
  
  // Custom Calendar Toggle behavior
  customCalIcon.addEventListener('click', (e) => {
    e.stopPropagation();
    if (isPickerOpen) {
      primaryTimeInput.blur();
      isPickerOpen = false;
    } else {
      try {
        primaryTimeInput.showPicker();
        isPickerOpen = true;
      } catch (err) {
        primaryTimeInput.focus();
        isPickerOpen = true;
      }
    }
  });

  primaryTimeInput.addEventListener('blur', () => { setTimeout(() => isPickerOpen = false, 150); });
  primaryTimeInput.addEventListener('click', () => { isPickerOpen = true; });

  primaryTimeInput.addEventListener('change', handleScrubberChange);
  
  // Slider input handling
  hourSlider.addEventListener('input', (e) => {
    const selectedMins = parseInt(e.target.value, 10);
    const scrubberTime = currentRealTime.setZone('local').plus({ seconds: relativeOffsetSeconds });
    const newScrubberDate = scrubberTime.set({ hour: Math.floor(selectedMins / 60), minute: selectedMins % 60, second: 0 });
    
    if (!settings.scrubMode) {
      settings.scrubMode = true;
      scrubbToggleCb.checked = true;
      saveSettings(settings); // fire-and-forget
    }

    const diff = newScrubberDate.diff(currentRealTime.setZone('local'), 'seconds').seconds;
    relativeOffsetSeconds = diff;
    
    updateScrubberInput();
    renderTimezones();
  });

  formatToggleCb.addEventListener('change', handleFormatToggle);
  scrubbToggleCb.addEventListener('change', handleScrubToggle);
  addTzBtn.addEventListener('click', handleAddTz);
  
  // Dynamically populate custom dropdown ONLY when typing
  tzSearch.addEventListener('input', (e) => {
    const query = e.target.value.toLowerCase().trim();
    customDropdown.innerHTML = '';
    
    if (query.length > 0) {
      // Find matching items by our compound search string
      const matches = allTimezoneOptions.filter(opt => opt.searchStr.includes(query));

      // Use a Set to ensure unique values in the dropdown
      const uniqueValues = new Set();
      let addedCount = 0;

      for (const match of matches) {
        if (addedCount >= 50) break;
        if (!uniqueValues.has(match.value)) {
          uniqueValues.add(match.value);
          
          const item = document.createElement('div');
          item.className = 'dropdown-item';
          item.textContent = match.display;
          
          item.addEventListener('click', () => {
            tzSearch.value = match.value;
            customDropdown.classList.remove('visible');
            handleAddTz(); // Auto add when selecting!
          });
          
          customDropdown.appendChild(item);
          addedCount++;
        }
      }
      
      if (addedCount > 0) {
        customDropdown.classList.add('visible');
      } else {
        customDropdown.classList.remove('visible');
      }
    } else {
      customDropdown.classList.remove('visible');
    }
  });

  // Hide dropdown if clicked outside
  document.addEventListener('click', (e) => {
    if (!tzSearch.contains(e.target) && !customDropdown.contains(e.target)) {
      customDropdown.classList.remove('visible');
    }
  });

  // Cleaned up redundant urlParams check

  // Set the scrubber to "now" and render all clocks
  handleReset();
  
  // Check pinned state
  chrome.storage.local.get(['pinnedWindowId'], (result) => {
    if (result.pinnedWindowId) {
      chrome.windows.get(result.pinnedWindowId, (win) => {
        if (chrome.runtime.lastError || !win) {
          chrome.storage.local.remove('pinnedWindowId');
        } else {
          pinBtn.textContent = '❌';
          pinBtn.title = 'Close pinned window';
        }
      });
    }
  });

  // Start the ticking clock
  clockTimer = setInterval(tickClock, 1000);
  
  // Render the new ruler
  drawRuler();
}

function drawRuler() {
  const rulerBg = document.getElementById('ruler-bg');
  if (!rulerBg) return;
  rulerBg.innerHTML = '';
  // 24 hours
  for (let i = 0; i <= 24; i++) {
    const pct = (i / 24) * 100;
    
    // Major tick
    const majorTick = document.createElement('div');
    majorTick.className = 'tick major';
    majorTick.style.left = `${pct}%`;
    rulerBg.appendChild(majorTick);
    
    // Specific Apple-like label drawing
    // We draw a label every 3 hours (e.g., 3, 6, 9, 12, 15, 18, 21) to look well-spaced
    // Wait, let's draw every 3 hours. 0, 3, 6, 9, 12, 15, 18, 21, 24
    if (i % 3 === 0) {
      if (i > 0 && i < 24) { // Don't draw at exactly 0 and 24 to avoid edge clipping/overflow
        const label = document.createElement('div');
        label.className = 'tick-label';
        label.style.left = `${pct}%`;
        
        let hrStr = '';
        if (settings.use24HourFormat) {
          hrStr = `${i}:00`;
        } else {
          let h = i;
          let ampm = 'AM';
          if (h >= 12) {
            ampm = 'PM';
            if (h > 12) h -= 12;
          }
          if (h === 0) h = 12;
          hrStr = `${h} ${ampm}`;
        }
        label.textContent = hrStr;
        rulerBg.appendChild(label);
      }
    }
    
    // Minor ticks
    if (i < 24) {
      // 3 minor ticks means every 15 minutes
      for (let j = 1; j <= 3; j++) {
        const minorPct = pct + ((j / 4) * (100 / 24));
        const minorTick = document.createElement('div');
        minorTick.className = 'tick minor';
        minorTick.style.left = `${minorPct}%`;
        rulerBg.appendChild(minorTick);
      }
    }
  }
}


function tickClock() {
  if (settings.scrubMode) return; // Freeze time updates!

  currentRealTime = DateTime.now();
  
  // Update the UI if the user isn't currently interacting with the inputs OR dragging
  if (document.activeElement !== primaryTimeInput && !draggedItem) {
    updateScrubberInput();
    renderTimezones();
  }
}

function handleReset() {
  currentRealTime = DateTime.now();
  relativeOffsetSeconds = 0;
  
  // Turn off scrub mode on explicitly hitting reset
  if (settings.scrubMode) {
    settings.scrubMode = false;
    scrubbToggleCb.checked = false;
    saveSettings(settings); // Fire and forget
  }

  updateScrubberInput();
  renderTimezones();
}

function updateScrubberInput() {
  // Set the primary scrubber value. 
  // It represents local system time + our scrubbed offset
  const scrubberTime = currentRealTime.setZone('local').plus({ seconds: relativeOffsetSeconds });
  primaryTimeInput.value = scrubberTime.toFormat("yyyy-MM-dd'T'HH:mm:ss");
  
  // Sync the slider
  const mins = scrubberTime.hour * 60 + scrubberTime.minute;
  if(document.activeElement !== hourSlider) {
    hourSlider.value = mins;
  }
  
  
  if (unixTimestampEl) {
    if (document.activeElement !== unixTimestampEl) {
      unixTimestampEl.value = Math.floor(scrubberTime.toMillis() / 1000);
    }
  }

  updateScrubberTooltip(mins, scrubberTime);
}

function updateScrubberTooltip(mins, scrubberTime) {
  const tooltip = document.getElementById('scrubber-tooltip');
  if (!tooltip) return;
  const percent = mins / 1439;
  tooltip.style.left = `calc(10px + ${percent} * (100% - 20px))`;
  
  const timeFormat = settings.use24HourFormat ? 'HH:mm' : 'h:mm a';
  let timeStr = scrubberTime.toFormat(timeFormat);
  
  // To mimic the offset look from the image selectively, if offset is not 0
  if (relativeOffsetSeconds !== 0) {
    const totalMinutes = Math.floor(relativeOffsetSeconds / 60);
    const hrs = Math.floor(Math.abs(totalMinutes) / 60);
    const mns = Math.abs(totalMinutes) % 60;
    const sign = totalMinutes >= 0 ? '+' : '-';
    // example: +5h00
    const offsetStr = `${sign}${hrs}h${mns.toString().padStart(2, '0')}`;
    tooltip.textContent = `${timeStr} (${offsetStr})`;
  } else {
    tooltip.textContent = timeStr;
  }
  
  // Smart boundary collision detection
  tooltip.style.setProperty('--shiftX', '0px'); // Reset first to measure true center
  const rect = tooltip.getBoundingClientRect();
  const wrap = document.getElementById('scrubber-wrap').getBoundingClientRect();
  
  let shiftX = 0;
  // 4px edge padding
  if (rect.left < wrap.left + 4) {
    shiftX = (wrap.left + 4) - rect.left;
  } else if (rect.right > wrap.right - 4) {
    shiftX = (wrap.right - 4) - rect.right;
  }
  
  if (shiftX !== 0) {
    tooltip.style.setProperty('--shiftX', `${shiftX}px`);
  }
}

async function handleScrubToggle(e) {
  settings.scrubMode = e.target.checked;
  await saveSettings(settings);
  if (!settings.scrubMode) {
    handleReset(); // Snaps back to live ticking clock if disabled!
  }
}

function handleScrubberChange(e) {
  const newScrubberDate = DateTime.fromISO(e.target.value);
  if (!newScrubberDate.isValid) return;

  // Auto-enable scrub mode if they manually picked a time to permanently freeze it
  if (!settings.scrubMode) {
    settings.scrubMode = true;
    scrubbToggleCb.checked = true;
    saveSettings(settings);
  }

  const diff = newScrubberDate.diff(currentRealTime.setZone('local'), 'seconds').seconds;
  relativeOffsetSeconds = diff;
  
  updateScrubberInput();
  renderTimezones();
}

async function handleThemeToggle() {
  settings.theme = settings.theme === 'light' ? 'dark' : 'light';
  document.body.classList.toggle('light-mode', settings.theme === 'light');
  themeBtn.textContent = settings.theme === 'light' ? '🌙' : '☀️';
  await saveSettings(settings);
}

async function handleViewToggle() {
  settings.viewMode = settings.viewMode === 'list' ? 'grid' : 'list';
  if (settings.viewMode === 'list') {
    timezoneListContainer.classList.add('list-mode');
    viewToggleBtn.textContent = '⊞'; // grid icon implies "switch to grid"
  } else {
    timezoneListContainer.classList.remove('list-mode');
    viewToggleBtn.textContent = '☰'; // list icon implies "switch to list"
  }
  await saveSettings(settings);
}

function handlePin() {
  chrome.storage.local.get(['pinnedWindowId'], (result) => {
    if (result.pinnedWindowId) {
      // Window is open, close it
      chrome.windows.remove(result.pinnedWindowId, () => {
        chrome.storage.local.remove('pinnedWindowId');
        pinBtn.textContent = '📌';
        pinBtn.title = 'Pop out into pinned window';
      });
    } else {
      // Open new pinned window
      chrome.windows.create({
        url: chrome.runtime.getURL('popup.html?mode=pinned'),
        type: 'popup',
        width: 520,
        height: 580,
        focused: true
      }, (win) => {
        chrome.storage.local.set({ pinnedWindowId: win.id });
        pinBtn.textContent = '❌';
        pinBtn.title = 'Close pinned window';
      });
    }
  });
}

async function handleFormatToggle(e) {
  settings.use24HourFormat = e.target.checked;
  await saveSettings(settings);
  drawRuler(); // Redraw ruler labels
  updateScrubberInput(); // Update tooltip format
  renderTimezones();
}

async function handleAddTz() {
  let tz = tzSearch.value.trim();
  if (!tz) return;

  // Manual fast-mappings if the user typed an abbreviation explicitly without selecting datalist
  const rawInput = tz.toUpperCase();
  const directMapping = {
    'EST': 'America/New_York', 'EDT': 'America/New_York', 'ET': 'America/New_York',
    'CST': 'America/Chicago', 'CDT': 'America/Chicago', 'CT': 'America/Chicago',
    'MST': 'America/Denver', 'MDT': 'America/Denver', 'MT': 'America/Denver',
    'PST': 'America/Los_Angeles', 'PDT': 'America/Los_Angeles', 'PT': 'America/Los_Angeles',
    'GMT': 'Europe/London', 'BST': 'Europe/London',
    'CET': 'Europe/Paris', 'CEST': 'Europe/Paris',
    'IST': 'Asia/Kolkata'
  };

  if (directMapping[rawInput]) {
    tz = directMapping[rawInput];
  } else if (/^(UTC|GMT)[+-]?\d+$/.test(rawInput)) {
    // Standardize to UTC for Luxon (e.g. GMT-7 -> UTC-7)
    tz = rawInput.replace('GMT', 'UTC');
  } else {
    // Fix casing for IANA if they typed manually (e.g., 'america/new_york' -> 'America/New_York')
    const foundIana = commonTimezones.find(t => t.toLowerCase() === tz.toLowerCase());
    if (foundIana) tz = foundIana;
  }

  if (settings.timezones.includes(tz)) {
    tzSearch.value = '';
    return;
  }
  
  // Verify it's a valid timezone by checking if Luxon considers it valid
  const testTz = DateTime.now().setZone(tz);
  if (!testTz.isValid) {
    alert('Invalid or unrecognized timezone. Please select an IANA timezone from the list (e.g. Europe/London).');
    return;
  }

  settings.timezones.push(tz);
  await saveSettings(settings);
  
  tzSearch.value = '';
  renderTimezones();
}

async function handleRemoveTz(tzToRemove) {
  settings.timezones = settings.timezones.filter(tz => tz !== tzToRemove);
  await saveSettings(settings);
  renderTimezones();
}

// Draw the cards on screen
function renderTimezones() {
  timezoneListContainer.innerHTML = '';
  const scrubberTime = currentRealTime.setZone('local').plus({ seconds: relativeOffsetSeconds });
  
  settings.timezones.forEach((tz, index) => {
    // Current real time calculated for target timezone + relative scrubbing offset
    // This allows DST jumps to execute as if we literally traveled forward/backward in time
    const targetTime = currentRealTime.setZone(tz).plus({ seconds: relativeOffsetSeconds });
    
    // Formatting logic
    const timeFormat = settings.use24HourFormat ? 'HH:mm:ss' : 'h:mm:ss a';
    const timeString = targetTime.toFormat(timeFormat);
    const dateString = targetTime.toFormat('ccc, LLL dd, yyyy');
    const offsetString = `UTC${targetTime.toFormat('Z')}`;
    
    // Calculate +/- days
    const diffDaysRaw = targetTime.startOf('day').diff(scrubberTime.startOf('day'), 'days').days;
    const diffDays = Math.round(diffDaysRaw);
    let dayIndicator = '';
    if (diffDays > 0) {
      dayIndicator = `<span class="day-pill plus">+${diffDays} Day${diffDays > 1 ? 's' : ''}</span>`;
    } else if (diffDays < 0) {
      dayIndicator = `<span class="day-pill minus">${diffDays} Day${diffDays < -1 ? 's' : ''}</span>`;
    }

    // Working Hours Check (9am - 5pm)
    const isWorkingHours = targetTime.hour >= 9 && targetTime.hour < 17;
    const workDotColor = isWorkingHours ? '#10b981' : 'rgba(156, 163, 175, 0.3)';
    const workDotTitle = isWorkingHours ? 'Working Hours (9 AM - 5 PM)' : 'Outside Working Hours';
    const workDot = `<span style="display:inline-block; width:8px; height:8px; border-radius:50%; background-color:${workDotColor}; margin-right:6px;" title="${workDotTitle}"></span>`;

    // Calculate Relative Time Difference (e.g., 12h ahead)
    const localOffsetMinutes = scrubberTime.offset; 
    const targetOffsetMinutes = targetTime.offset;
    const diffMins = targetOffsetMinutes - localOffsetMinutes;

    let diffText = 'Same time';
    if (diffMins > 0) {
      const m = diffMins % 60;
      const h = Math.floor(diffMins / 60);
      diffText = `${h}h${m > 0 ? ` ${m}m` : ''} ahead`;
    } else if (diffMins < 0) {
      const m = Math.abs(diffMins) % 60;
      const h = Math.floor(Math.abs(diffMins) / 60);
      diffText = `${h}h${m > 0 ? ` ${m}m` : ''} behind`;
    }
    
    // Get the dynamic abbreviation if available (e.g., "MDT" or "MST")
    const abbr = targetTime.offsetNameShort || '';
    
    const isFixedUTC = tz.toUpperCase().startsWith('UTC');
    // Clean up location name for display (e.g., "America/New_York" -> "New York")
    const locationName = isFixedUTC ? tz.toUpperCase() : tz.split('/').pop().replace(/_/g, ' ');

    let displayOffsetString = `${tz} <span class="tz-relative-diff">${diffText}</span>`;
    if (!isFixedUTC && abbr && abbr !== offsetString) {
      // Calculate abbreviation for Jan vs Jul to determine if there's a DST counterpart
      const janAbbr = targetTime.set({ month: 1 }).offsetNameShort;
      const julAbbr = targetTime.set({ month: 7 }).offsetNameShort;
      
      let oppositeAbbr = null;
      if (janAbbr !== julAbbr) {
        oppositeAbbr = abbr === janAbbr ? julAbbr : janAbbr;
      }

      if (oppositeAbbr) {
        displayOffsetString = `<span style="font-weight:600;">${abbr} Active</span> <span style="opacity:0.75; margin-left:2px; font-size:0.65rem">(${oppositeAbbr} inactive)</span> <span class="tz-relative-diff">${diffText}</span>`;
      } else {
        displayOffsetString = `<span style="font-weight:600;">${abbr} Active</span> <span class="tz-relative-diff">${diffText}</span>`;
      }
    }

    const card = document.createElement('div');
    card.className = 'tz-card';
    card.draggable = true;
    card.dataset.index = index; 
    
    const hourDecimal = targetTime.hour + targetTime.minute / 60;
    card.style.background = getGradientForTime(hourDecimal);

    card.innerHTML = `
      <div class="tz-info">
        <div class="tz-header">
          <span class="tz-name">${workDot}${locationName}</span>
          <span class="tz-offset">${displayOffsetString}</span>
        </div>
        <div class="tz-body">
          <div class="tz-time">${timeString}</div>
          <div class="tz-date">${dateString}${dayIndicator}</div>
        </div>
      </div>
      <button class="remove-btn" title="Remove Timezone">&times;</button>
    `;

    // Attach listener for the specific remove button mapped to our data array
    const removeBtn = card.querySelector('.remove-btn');
    removeBtn.addEventListener('click', () => handleRemoveTz(tz));
    
    // Drag & Drop Event Listeners
    card.addEventListener('dragstart', handleDragStart);
    card.addEventListener('dragover', handleDragOver);
    card.addEventListener('drop', handleDrop);
    card.addEventListener('dragenter', handleDragEnter);
    card.addEventListener('dragleave', handleDragLeave);
    card.addEventListener('dragend', handleDragEnd);

    timezoneListContainer.appendChild(card);
  });
}

// Drag & Drop Logic
function handleDragStart(e) {
  draggedItem = this;
  e.dataTransfer.effectAllowed = 'move';
  this.style.opacity = '0.4';
}

function handleDragOver(e) {
  e.preventDefault(); // allow drop
  e.dataTransfer.dropEffect = 'move';
  return false;
}

function handleDragEnter(e) {
  if (this !== draggedItem) {
    this.classList.add('drag-over');
  }
}

function handleDragLeave(e) {
  this.classList.remove('drag-over');
}

async function handleDrop(e) {
  e.stopPropagation();
  this.classList.remove('drag-over');
  
  if (draggedItem !== this) {
    const fromIndex = parseInt(draggedItem.dataset.index);
    const toIndex = parseInt(this.dataset.index);
    
    // Reorder array
    const movedTz = settings.timezones.splice(fromIndex, 1)[0];
    settings.timezones.splice(toIndex, 0, movedTz);
    
    await saveSettings(settings);
    renderTimezones();
  }
  return false;
}

function handleDragEnd(e) {
  this.style.opacity = '1';
  document.querySelectorAll('.tz-card').forEach(c => c.classList.remove('drag-over'));
  draggedItem = null;
}

// Trigger init once DOM is ready
document.addEventListener('DOMContentLoaded', init);
