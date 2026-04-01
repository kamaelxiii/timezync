# TimeZync

TimeZync is a Google Chrome extension designed for seamless multi-timezone comparison and conversion. Whether you're coordinating with a global team, planning international events, or just keeping track of friends abroad, TimeZync provides an intuitive, glassmorphic interface with advanced time-scrubbing capabilities.

## ✨ Features

- **Multi-Timezone Conversion:** Instantly view and compare time across multiple timezones.
- **Automatic DST Handling:** Daylight Saving Time is automatically calculated via the Luxon library so you never have to worry about offsets manually.
- **Time Scrubber (Slider):** Effortlessly slide through time to see how the hours align in different zones—perfect for scheduling meetings.
- **Unix Timestamp Integration:** View, copy, and paste Unix timestamps directly within the extension.
- **Dynamic Search Filtering:** Quickly find and add new timezones with an integrated dropdown search.
- **Customizable Interface:** Choose between Light and Dark themes, Grid or List view layouts, and toggle between 12-hour and 24-hour time formats.
- **Real-Time Sync:** One-click reset button to quickly snap back to the current real-time.
- **Pin Mode:** Pop out the extension into a dedicated (pinned) window.

## 🚀 Installation (Developer Mode)

Since this extension might not be published on the Chrome Web Store yet, you can install it locally:

1. Clone this repository or download the source code as a ZIP file and extract it.
2. Open Google Chrome and navigate to `chrome://extensions/`.
3. Enable **"Developer mode"** using the toggle switch in the top right corner.
4. Click the **"Load unpacked"** button in the top left.
5. Select the `timezync` directory that you cloned/extracted.
6. The TimeZync extension icon should now appear in your browser's toolbar!

## 🛠️ Built With

- **HTML5 / CSS3 / Vanilla JavaScript**
- **Luxon (lib/luxon.min.js):** For highly accurate timezone math and formatting.
- **Chrome Extensions API:** For local storage configuration persistence.

## 💡 Usage

1. Click on the extension icon in your Chrome toolbar.
2. **Add Timezones:** Search for a timezone (e.g., "Europe/London") in the input field and click "Add".
3. **Scrub Mode:** Enable the "Scrub Mode" checkbox and use the slider or the primary time input to step forward or backward in time. All other timezones will update interactively.
4. **Customization:** Click the gear/toggles to switch viewing modes, themes, or 12/24 hour displays.
5. **Unix Timestamps:** Use the Unix field inside the main scrubber to copy the current Unix time or paste a Unix time to sync all clocks to it.

## 📄 License

This project is open-source. Feel free to modify and distribute as needed.
