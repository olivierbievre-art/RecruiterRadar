// RecruiterRadar Extension — Popup Script v1.9

const SUPABASE_URL = 'https://hmekaozqikoyzoxxjfeb.supabase.co';
const SUPABASE_KEY = 'sb_publishable_EitWm3u_b-tjDn-DKssxlA_xvRruZPT';

const noJobState    = document.getElementById('no-job-state');
const jobForm       = document.getElementById('job-form');
const successState  = document.getElementById('success-state');
const sourceBadge   = document.getElementById('source-badge');
const saveBtn       = document.getElementById('save-btn');
const clearBtn      = document.getElementById('clear-btn');
const addAnotherBtn = document.getElementById('add-another-btn');
const fRole         = document.getElementById('f-role');
const fCompany      = document.getElementById('f-company');
const fAgency       = document.getElementById('f-agency');
const fLocation     = document.getElementById('f-location');
const fWorkmode     = document.getElementById('f-workmode');
const fType         = document.getElementById('f-type');
const fSalary       = document.getElementById('f-salary');
const fDate         = document.getElementById('f-date');

function showState(state) {
  noJobState.style.display   = state === 'empty'   ? 'block' : 'none';
  jobForm.style.display      = state === 'form'    ? 'block' : 'none';
  successState.style.display = state === 'success' ? 'block' : 'none';
}

function today() {
  return new Date().toISOString().split('T')[0];
}

function cleanText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function fillForm(job) {
  fRole.value     = job.role || '';
  fCompany.value  = job.company || '';
  fAgency.value   = job.agency || '';
  fLocation.value = (job.location || '').replace(/·.*$/, '').trim();
  fSalary.value   = job.salary || '';
  fDate.value     = today();

  if (job.workMode && fWorkmode.querySelector('option[value="' + job.workMode + '"]')) {
    fWorkmode.value = job.workMode;
  }
  if (job.type && fType.querySelector('option[value="' + job.type + '"]')) {
    fType.value = job.type;
  }
  if (job.source) sourceBadge.textContent = job.source;
}

async function getSupabaseSession() {
  return new Promise((resolve) => {
    chrome.storage.local.get(['rrSession'], (result) => {
      const cached = result.rrSession || null;

      chrome.tabs.query({ url: 'https://recruiter-radar.com/*' }, (tabs) => {
        if (!tabs || tabs.length === 0) {
          resolve(cached);
          return;
        }

        chrome.scripting.executeScript({
          target: { tabId: tabs[0].id },
          func: () => {
            try {
              const keys = Object.keys(localStorage);
              const supabaseKey = keys.find(
                k => k.startsWith('sb-') && k.endsWith('-auth-token')
              );
              if (!supabaseKey) return null;

              const raw = localStorage.getItem(supabaseKey);
              if (!raw) return null;

              const parsed = JSON.parse(raw);
              const s = parsed?.currentSession || parsed?.session || parsed;

              if (!s || !s.access_token) return null;

              return {
                access_token: s.access_token,
                refresh_token: s.refresh_token,
                user: s.user
              };
            } catch (e) {
              return null;
            }
          }
        }, (results) => {
          const liveSession = results && results[0] ? results[0].result : null;

          if (liveSession && liveSession.access_token) {
            chrome.storage.local.set({ rrSession: liveSession });
            resolve(liveSession);
          } else {
            resolve(cached);
          }
        });
      });
    });
  });
}

function detectWorkMode(text) {
  const t = (text || '').toLowerCase();
  if (t.includes('hybrid')) return 'Hybrid';
  if (t.includes('remote')) return 'Remote';
  if (t.includes('on-site') || t.includes('onsite')) return 'On-site';
  if (t.includes('flexible')) return 'Flexible';
  return '';
}

function detectType(text) {
  const t = (text || '').toLowerCase();
  if (t.includes('contract') || t.includes('day rate') || t.includes('/day')) return 'Contract';
  return 'Permanent';
}

function extractSalary(text) {
  const t = cleanText(text);
  const patterns = [
    /€\s?\d[\d,]*(?:\.\d+)?\s?(?:-|to)\s?€?\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:per year|a year|year|annum|pa))?/i,
    /€\s?\d[\d,]*(?:\.\d+)?\s?(?:per year|a year|year|annum|pa|\/day|per day)/i
  ];

  for (const p of patterns) {
    const m = t.match(p);
    if (m) return cleanText(m[0]);
  }
  return '';
}

async function extractFromActiveTab() {
  return new Promise((resolve) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs && tabs[0] ? tabs[0] : null;
      const url = tab && tab.url ? tab.url : '';

      const isJobPage =
        url.includes('linkedin.com/jobs') ||
        url.includes('irishjobs.ie') ||
        url.includes('indeed.com') ||
        url.includes('jobs.ie');

      if (!tab || !tab.id || !isJobPage) {
        resolve(null);
        return;
      }

      chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          const clean = (text) => (text || '').replace(/\s+/g, ' ').trim();

          const getText = (selectors) => {
            for (const sel of selectors) {
              const nodes = Array.from(document.querySelectorAll(sel));
              for (const el of nodes) {
                const val = clean(el.textContent);
                if (val) return val;
              }
            }
            return '';
          };

          const pageText = (document.body && document.body.innerText ? document.body.innerText : '').slice(0, 15000);
          const host = window.location.hostname;
          const isLinkedIn = host.includes('linkedin.com');

          let role = '';
          let company = '';
          let location = '';
          let source = 'Other Job Board';

          if (isLinkedIn) {
            source = 'LinkedIn';
            role = getText([
              'h1.t-24',
              'h1.jobs-unified-top-card__job-title',
              '.job-details-jobs-unified-top-card__job-title h1',
              '.jobs-unified-top-card__job-title h1',
              'h1.topcard__title',
              '.t-24.t-bold',
              'h1'
            ]);
            company = getText([
              '.job-details-jobs-unified-top-card__company-name a',
              '.jobs-unified-top-card__company-name a',
              '.topcard__org-name-link',
              '.jobs-unified-top-card__company-name',
              '.job-details-jobs-unified-top-card__company-name'
            ]);
            location = getText([
              '.job-details-jobs-unified-top-card__primary-description-container span',
              '.job-details-jobs-unified-top-card__primary-description span',
              '.job-details-jobs-unified-top-card__primary-description-without-modal span',
              '.jobs-unified-top-card__subtitle-primary-grouping span',
              '.topcard__flavor--bullet'
            ]);
          } else {
            role = getText(['h1.jobsearch-JobInfoHeader-title', 'h1.job-title', 'h1.title', 'h1']);
            company = getText(['.companyName', '.company-name a', '.company-name', '.employer-name', '.company']);
            location = getText(['.companyLocation', '.location', '.job-location', '[data-location]']);
          }

          return {
            role: role,
            company: company,
            agency: '',
            location: location,
            salary: '',
            type: '',
            workMode: '',
            source: source,
            url: window.location.href,
            pageText: pageText
          };
        }
      }, (results) => resolve(results && results[0] ? results[0].result : null));
    });
  });
}

chrome.storage.local.get(null, async (allStorage) => {
  const job = allStorage.pendingJob;

  if (job && job.role) {
    fillForm(job);
    showState('form');
    return;
  }

  const extracted = await extractFromActiveTab();

  if (extracted && extracted.role) {
    extracted.workMode = detectWorkMode(extracted.pageText);
    extracted.type = detectType(extracted.pageText);
    extracted.salary = extractSalary(extracted.pageText);
    fillForm(extracted);
    showState('form');
  } else {
    showState('empty');
  }
});

saveBtn.addEventListener('click', async () => {
  if (!fRole.value.trim()) {
    fRole.style.borderColor = '#EF4444';
    fRole.focus();
    return;
  }

  saveBtn.disabled = true;
  saveBtn.textContent = 'Saving…';

  try {
    const session = await getSupabaseSession();

    if (!session || !session.access_token) {
      saveBtn.textContent = 'Please log in to RecruiterRadar first';
      saveBtn.style.background = '#EF4444';
      setTimeout(() => {
        chrome.tabs.create({ url: 'https://recruiter-radar.com' });
        window.close();
      }, 1500);
      return;
    }

    const storage = await new Promise((resolve) => chrome.storage.local.get(['pendingJob'], resolve));
    const pendingJob = storage.pendingJob || {};

    const entry = {
      company: fCompany.value.trim() || 'Confidential Client',
      agency: fAgency.value.trim() || '',
      role: fRole.value.trim(),
      location: fLocation.value.trim() || 'Dublin',
      work_mode: fWorkmode.value || 'Hybrid',
      type: fType.value || 'Permanent',
      salary: fSalary.value.trim() || '',
      status: 'Applied',
      source: sourceBadge.textContent || 'LinkedIn',
      date_applied: fDate.value || today(),
      user_id: session.user.id,
      status_updated_at: today(),
      job_url: pendingJob.url || '',
      cv_url: '',
      notes: '',
      contact: '',
      seniority: '',
      experience: '',
      industry: ''
    };

    console.log('Saving to:', SUPABASE_URL + '/rest/v1/applications');
    console.log('Using schema:', 'public');

    const res = await fetch(SUPABASE_URL + '/rest/v1/applications', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_KEY,
        'Authorization': 'Bearer ' + session.access_token,
        'Prefer': 'return=representation',
        'Accept-Profile': 'public',
        'Content-Profile': 'public'
      },
      body: JSON.stringify(entry)
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error('[RR popup] Save response:', errText);

      if (res.status === 401) {
        chrome.storage.local.remove('rrSession');
        throw new Error('Session expired — open recruiter-radar.com and sign in again');
      }

      throw new Error('Save failed (' + res.status + ')');
    }

    chrome.storage.local.remove('pendingJob');
    showState('success');
  } catch (err) {
    console.error('[RR popup] Save error:', err);
    saveBtn.disabled = false;
    saveBtn.style.background = '#EF4444';
    saveBtn.textContent = 'Error: ' + err.message;

    setTimeout(() => {
      saveBtn.style.background = '#F59E0B';
      saveBtn.textContent = '+ Add to My Tracker';
    }, 4000);
  }
});

clearBtn.addEventListener('click', () => {
  chrome.storage.local.remove('pendingJob');
  showState('empty');
});

addAnotherBtn.addEventListener('click', () => {
  showState('empty');
});