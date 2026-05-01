# RecruiterRadar Chrome Extension

Save job postings directly to your RecruiterRadar tracker with one click.

## What it does

- Adds a **Save to RecruiterRadar** button on LinkedIn, IrishJobs and Indeed job pages
- Automatically extracts: role, company, location, work mode, type, salary
- Opens a mini form in the extension popup to review and confirm before saving
- Saves directly to your RecruiterRadar tracker via Supabase

## Installation (Chrome / Brave / Edge)

1. Open Chrome and go to: `chrome://extensions`
2. Enable **Developer mode** (toggle in top right)
3. Click **Load unpacked**
4. Select this folder (`recruiterradar-extension`)
5. The RecruiterRadar icon appears in your toolbar

## How to use

### Method 1 — Button on the page
1. Open any job posting on LinkedIn, IrishJobs or Indeed
2. Click the amber **Save to RecruiterRadar** button that appears on the page
3. Click the extension icon in your toolbar
4. Review the extracted details, edit if needed
5. Click **+ Add to My Tracker**

### Method 2 — Extension popup
1. Click the RecruiterRadar icon in your toolbar while on a job page
2. The form pre-fills with extracted job data
3. Review, edit and save

## Important — Login Required

You must be logged into recruiter-radar.com in the same browser for saving to work.
The extension reads your session from the browser to authenticate with Supabase.

If you get a "Please log in" error:
1. Go to https://recruiter-radar.com
2. Log in
3. Come back to the job page and try again

## Supported Sites

- LinkedIn (linkedin.com/jobs/*)
- IrishJobs (irishjobs.ie)
- Indeed (indeed.com, ie.indeed.com)
- Jobs.ie

## Files

| File | Purpose |
|------|---------|
| manifest.json | Extension configuration |
| content.js | Injects button on job pages + extracts data |
| content.css | Styles for injected button and toast |
| popup.html | Extension popup UI |
| popup.js | Popup logic + Supabase save |
| icon*.png | Extension icons |

## Updating

When a new version is available:
1. Replace the files in this folder
2. Go to `chrome://extensions`
3. Click the refresh icon on the RecruiterRadar extension
