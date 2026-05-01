// RecruiterRadar — Content Script v18 (stable SPA navigation + better agency/company detection)

(function () {
  'use strict';

  console.log('[RR] content.js loaded on', window.location.href);

  const host = window.location.hostname;
  const isLinkedIn = host.includes('linkedin.com');
  const isIrishJobs = host.includes('irishjobs.ie');
  const isIndeed = host.includes('indeed.com');
  const isJobsIe = host.includes('jobs.ie');

  let rrLastUrl = window.location.href;
  let rrReinjectTimer = null;
  let rrHeartbeat = null;

  function cleanText(text) {
    let t = (text || '').replace(/\s+/g, ' ').trim();
    t = t.replace(/\d[\d,.kK]*\s*followers?/ig, '');
    t = t.replace(/\d[\d,.kK]*\s*employees?/ig, '');
    t = t.replace(/\d+\+?\s*applicants?/ig, '');
    t = t.replace(/Actively hiring/ig, '');
    t = t.replace(/Easy Apply/ig, '');
    t = t.replace(/Promoted/ig, '');
    return t.trim();
  }

  function cleanCompanyName(text) {
    let t = cleanText(text);
    t = t.split('·')[0];
    t = t.split('|')[0];
    t = t.replace(/\s+-\s+.*$/, '');
    t = t.replace(/\d[\d,.kK]*\s*followers?/ig, '');
    t = t.replace(/\d[\d,.kK]*\s*employees?/ig, '');
    return t.trim();
  }

  function isJobPage() {
    const url = window.location.href;
    if (isLinkedIn) return url.includes('/jobs/');
    if (isIrishJobs) return true;
    if (isIndeed) return true;
    if (isJobsIe) return true;
    return false;
  }

  function getText(selectors) {
    for (const sel of selectors) {
      try {
        const nodes = Array.from(document.querySelectorAll(sel));
        for (const el of nodes) {
          const val = cleanText(el.textContent);
          if (val) return val;
        }
      } catch (e) {}
    }
    return '';
  }

  function findLabeledValue(labels) {
    const text = cleanText(document.body ? (document.body.innerText || document.body.textContent || '') : '');
    for (const label of labels) {
      const re = new RegExp(label + '\\s*:?\\s*([^\\n\\r]+)', 'i');
      const m = text.match(re);
      if (m && m[1]) return cleanText(m[1]);
    }
    return '';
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
      /€?\s*(\d[\d,kK,.]*(?:\.\d+)?)\s*(?:-|\s*to\s*)\s*€?\s*(\d[\d,kK,.]*(?:\.\d+)?)\s*(?:per year|a year|year|annum|pa|\/annum)?/i,
      /€?\s*(\d[\d,kK,.]*(?:\.\d+)?)\s*(?:per year|a year|year|annum|pa|\/day|per day|\/annum)/i,
      /\d[\d,kK,.]*(?:\.\d+)?\s?€\s?(?:per year|a year|year|annum|pa|\/day|per day)/i
    ];
    for (const p of patterns) {
      const m = t.match(p);
      if (m) return cleanText(m[0]);
    }
    return '';
  }

  function extractLinkedInLocation() {
    return getText([
      '.job-details-jobs-unified-top-card__primary-description-container span',
      '.job-details-jobs-unified-top-card__primary-description span',
      '.job-details-jobs-unified-top-card__primary-description-without-modal span',
      '.jobs-unified-top-card__subtitle-primary-grouping span',
      '.topcard__flavor--bullet',
      '.topcard__flavor'
    ]);
  }

  function looksLikeAgencyName(name) {
    if (!name) return false;
    const lc = name.toLowerCase();
    const agencyWords = [
      'recruitment',
      'recruiter',
      'recruiters',
      'staffing',
      'talent',
      'search',
      'resourcing',
      'consulting',
      'jobs',
      'executive search',
      'headhunt',
      'headhunting'
    ];
    return agencyWords.some(word => lc.includes(word));
  }

  function hasHiddenClientSignal(text) {
    const signals = [
      'our client',
      'my client',
      'client is looking',
      'client is seeking',
      'client seeks',
      'our customer',
      'on behalf of our client',
      'on behalf of a client',
      'for one of our clients',
      'for one of my clients',
      'we are recruiting for our client',
      'we are hiring for our client',
      'we are recruiting for a client',
      'we are hiring for a client',
      'working with a client',
      'working with one of our clients',
      'retained by',
      'exclusive mandate',
      'confidential client',
      'confidential organisation',
      'confidential company',
      'customer is seeking',
      'customer is looking'
    ];
    return signals.some(signal => text.includes(signal));
  }

  function looksLikeDirectEmployer(pageText) {
    const text = (pageText || '').toLowerCase();
    const signals = [
      'join our team',
      'about us',
      'our mission',
      'our culture',
      'work with us',
      'join us',
      'we offer',
      'why join us',
      'about the company',
      'who we are'
    ];
    return signals.some(signal => text.includes(signal));
  }

  function extractNamedClientFromText(pageText) {
    const text = pageText || '';

    const patterns = [
      /\bour client[,:\s-]+([A-Z][A-Za-z0-9&'().,\- ]{2,60})/i,
      /\bon behalf of\s+([A-Z][A-Za-z0-9&'().,\- ]{2,60})/i,
      /\brecruiting for\s+([A-Z][A-Za-z0-9&'().,\- ]{2,60})/i,
      /\bhiring for\s+([A-Z][A-Za-z0-9&'().,\- ]{2,60})/i,
      /\bworking with\s+([A-Z][A-Za-z0-9&'().,\- ]{2,60})/i
    ];

    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match && match[1]) {
        let candidate = cleanCompanyName(match[1]);

        candidate = candidate
          .replace(/\b(is|who|that|seeking|looking|to|for|based|has)\b.*$/i, '')
          .replace(/[.,;:].*$/, '')
          .trim();

        if (
          candidate &&
          candidate.length > 2 &&
          !looksLikeAgencyName(candidate) &&
          !/^our client$/i.test(candidate) &&
          !/^a leading/i.test(candidate)
        ) {
          return candidate;
        }
      }
    }

    return '';
  }

  function classifyCompanyAgency(company, agency, pageText) {
    let c = cleanCompanyName(company || '');
    let a = cleanCompanyName(agency || '');
    const text = (pageText || '').toLowerCase();

    const hiddenClientSignals = [
      'our client',
      'my client',
      'client is looking',
      'client is seeking',
      'client seeks',
      'our customer',
      'on behalf of our client',
      'on behalf of a client',
      'for one of our clients',
      'for one of my clients',
      'we are recruiting for our client',
      'we are hiring for our client',
      'we are recruiting for a client',
      'we are hiring for a client',
      'working with a client',
      'working with one of our clients',
      'retained by',
      'exclusive mandate',
      'confidential client',
      'confidential organisation',
      'confidential company',
      'customer is seeking',
      'customer is looking'
    ];

    const hasHiddenClient = hiddenClientSignals.some(signal => text.includes(signal));
    const employerStyle = looksLikeDirectEmployer(pageText);
    const namedClient = extractNamedClientFromText(pageText);

    let companyHidden = false;

    // Move agency-looking visible name into agency first
    if (looksLikeAgencyName(c)) {
      if (!a) a = c;
      c = '';
    }

    // If the text clearly names a client, use it
    if (namedClient) {
      c = namedClient;
      return {
        company: cleanCompanyName(c),
        agency: cleanCompanyName(a),
        companyHidden: false
      };
    }

    // Hidden-client wording: treat visible poster as agency
    if (hasHiddenClient) {
      if (!a && c) a = c;
      c = 'Confidential Client';
      companyHidden = true;

      return {
        company: c,
        agency: cleanCompanyName(a),
        companyHidden
      };
    }

    // Direct employer tone
    if (employerStyle && c && !looksLikeAgencyName(c)) {
      return {
        company: cleanCompanyName(c),
        agency: cleanCompanyName(a),
        companyHidden: false
      };
    }

    // Fallback: if company still looks like agency, push to agency
    if (c && looksLikeAgencyName(c)) {
      if (!a) a = c;
      c = 'Confidential Client';
      companyHidden = true;
    }

    if (c && a && c.toLowerCase() === a.toLowerCase()) {
      c = companyHidden ? 'Confidential Client' : '';
    }

    return {
      company: cleanCompanyName(c),
      agency: cleanCompanyName(a),
      companyHidden
    };
  }

  function extractJobData() {
    const pageText = cleanText(
      document.body ? (document.body.innerText || document.body.textContent || '') : ''
    ).slice(0, 20000);

    const data = {
      role: '',
      company: '',
      agency: '',
      companyHidden: false,
      location: '',
      workMode: '',
      type: '',
      salary: '',
      source: '',
      url: window.location.href
    };

    if (isLinkedIn) {
      data.source = 'LinkedIn';
      data.role = getText([
        'h1.t-24',
        'h1.jobs-unified-top-card__job-title',
        '.job-details-jobs-unified-top-card__job-title h1',
        '.jobs-unified-top-card__job-title h1',
        'h1.topcard__title',
        '.job-details-jobs-unified-top-card__job-title',
        '.t-24.t-bold',
        'h1'
      ]);
      data.company = cleanCompanyName(getText([
        '.job-details-jobs-unified-top-card__company-name a',
        '.jobs-unified-top-card__company-name a',
        '.topcard__org-name-link',
        '.jobs-unified-top-card__company-name',
        '.job-details-jobs-unified-top-card__company-name'
      ]));
      data.location = extractLinkedInLocation();
      data.workMode = detectWorkMode(pageText);
      data.type = detectType(pageText);
      data.salary = extractSalary(pageText);

    } else if (isIrishJobs) {
      data.source = 'IrishJobs';
      data.role = getText([
        'h1.job-title',
        'h1.title',
        '[data-testid="job-title"]',
        'h1'
      ]);
      data.company = cleanCompanyName(getText([
        '.company-name a',
        '.company-name',
        '.employer-name',
        '[data-testid="company-name"]',
        '[class*="company"] a',
        '[class*="company"]'
      ]));
      data.agency = cleanCompanyName(getText([
        '.agency-name',
        '.recruiter-name',
        '[data-testid="agency-name"]',
        '[data-testid="recruiter-name"]',
        '[class*="agency"] a',
        '[class*="agency"]',
        '[class*="recruiter"] a',
        '[class*="recruiter"]'
      ]));
      if (!data.agency) {
        data.agency = cleanCompanyName(findLabeledValue([
          'agency',
          'recruiter',
          'recruitment agency',
          'posted by'
        ]));
      }
      data.location = getText([
        '.location',
        '.job-location',
        '[data-location]',
        '[data-testid="location"]'
      ]);
      data.workMode = detectWorkMode(pageText);
      data.type = detectType(pageText);
      data.salary = extractSalary(pageText);

      const classified = classifyCompanyAgency(data.company, data.agency, pageText);
      data.company = classified.company;
      data.agency = classified.agency;
      data.companyHidden = classified.companyHidden;

    } else if (isIndeed) {
      data.source = 'Indeed';
      data.role = getText(['h1.jobsearch-JobInfoHeader-title', 'h1[data-jk]', 'h1']);
      data.company = cleanCompanyName(getText([
        '.jobsearch-CompanyInfoWithoutHeaderImage a',
        '[data-company-name]',
        '.companyName'
      ]));
      data.location = getText(['.companyLocation']);
      data.workMode = detectWorkMode(pageText);
      data.type = detectType(pageText);
      data.salary = extractSalary(pageText);

    } else if (isJobsIe) {
      data.source = 'Jobs.ie';
      data.role = getText(['h1', '.job-title', '.title']);
      data.company = cleanCompanyName(getText([
        '.company',
        '.employer',
        '.company-name'
      ]));
      data.location = getText(['.location', '.job-location']);
      data.workMode = detectWorkMode(pageText);
      data.type = detectType(pageText);
      data.salary = extractSalary(pageText);
    }

    Object.keys(data).forEach(function (k) {
      if (typeof data[k] === 'string') data[k] = cleanText(data[k]);
    });

    console.log('[RR] extracted:', data);
    return data;
  }

  function extractJobDataWithRetry(maxAttempts, delay) {
    return new Promise((resolve) => {
      let attempt = 0;

      function runAttempt() {
        attempt += 1;
        const jobData = extractJobData();
        const hasEnoughData = !!(jobData.role || jobData.company || jobData.agency);
        console.log('[RR] extraction attempt', attempt, jobData);

        if (hasEnoughData || attempt >= maxAttempts) {
          resolve(jobData);
          return;
        }
        setTimeout(runAttempt, delay);
      }

      runAttempt();
    });
  }

  function showToast(msg) {
    const old = document.getElementById('rr-toast');
    if (old) old.remove();

    const t = document.createElement('div');
    t.id = 'rr-toast';
    t.textContent = msg;
    t.style.position = 'fixed';
    t.style.bottom = '20px';
    t.style.right = '20px';
    t.style.background = '#065F46';
    t.style.color = '#6EE7B7';
    t.style.border = '1px solid #10B981';
    t.style.borderRadius = '10px';
    t.style.padding = '12px 18px';
    t.style.fontFamily = 'Segoe UI, sans-serif';
    t.style.fontSize = '13px';
    t.style.fontWeight = '600';
    t.style.zIndex = '2147483646';
    t.style.maxWidth = '300px';
    t.style.boxShadow = '0 4px 20px rgba(0,0,0,0.3)';
    document.body.appendChild(t);

    setTimeout(() => {
      if (t.parentNode) t.remove();
    }, 5000);
  }

  function resetButtonState(btn) {
    btn.textContent = '🎯 Save to RecruiterRadar';
    btn.disabled = false;
    btn.style.background = '#F59E0B';
    btn.style.color = '#000';
    btn.style.borderColor = '#F59E0B';
    btn.style.opacity = '1';
  }

  function cleanup() {
    const oldFab = document.getElementById('rr-fab');
    const oldToast = document.getElementById('rr-toast');
    if (oldFab) oldFab.remove();
    if (oldToast) oldToast.remove();
  }

  function injectButton() {
    if (!document.body) return;
    if (!isJobPage()) return;

    const existing = document.getElementById('rr-fab');
    if (existing && document.body.contains(existing)) return;
    if (existing) existing.remove();

    const fab = document.createElement('div');
    fab.id = 'rr-fab';
    fab.style.position = 'fixed';
    fab.style.bottom = '20px';
    fab.style.right = '20px';
    fab.style.zIndex = '2147483647';

    const btn = document.createElement('button');
    btn.id = 'rr-fab-btn';
    btn.type = 'button';
    btn.textContent = '🎯 Save to RecruiterRadar';
    btn.style.display = 'inline-flex';
    btn.style.alignItems = 'center';
    btn.style.gap = '8px';
    btn.style.padding = '12px 20px';
    btn.style.background = '#F59E0B';
    btn.style.color = '#000';
    btn.style.border = '2px solid #F59E0B';
    btn.style.borderRadius = '30px';
    btn.style.fontFamily = 'Segoe UI, sans-serif';
    btn.style.fontWeight = '700';
    btn.style.fontSize = '14px';
    btn.style.cursor = 'pointer';
    btn.style.boxShadow = '0 4px 20px rgba(245,158,11,0.45), 0 2px 8px rgba(0,0,0,0.3)';
    btn.style.transition = 'all 0.2s ease';

    btn.addEventListener('mouseenter', () => {
      btn.style.transform = 'translateY(-2px)';
      btn.style.boxShadow = '0 6px 25px rgba(245,158,11,0.5)';
    });

    btn.addEventListener('mouseleave', () => {
      btn.style.transform = 'translateY(0)';
      btn.style.boxShadow = '0 4px 20px rgba(245,158,11,0.45), 0 2px 8px rgba(0,0,0,0.3)';
    });

    btn.addEventListener('click', async function () {
      btn.textContent = '⏳ Extracting…';
      btn.disabled = true;
      btn.style.opacity = '0.7';
      btn.style.transform = 'none';

      let jobData;
      try {
        jobData = await extractJobDataWithRetry(6, 700);
      } catch (err) {
        console.error('[RR] extractJobDataWithRetry failed:', err);
        resetButtonState(btn);
        showToast('⚠️ Extraction failed.');
        return;
      }

      if (!jobData || (!jobData.role && !jobData.company && !jobData.agency)) {
        resetButtonState(btn);
        showToast('⚠️ Could not read this job yet.');
        return;
      }

      chrome.runtime.sendMessage({ action: 'saveJob', data: jobData }, (response) => {
        if (chrome.runtime.lastError) {
          console.error('[RR] messaging error:', chrome.runtime.lastError);
          resetButtonState(btn);
          showToast('⚠️ Extension error.');
          return;
        }

        if (!response || !response.success) {
          console.error('[RR] background save failed:', response);
          resetButtonState(btn);
          showToast('⚠️ Save failed.');
          return;
        }

        btn.textContent = '✅ Captured! Click toolbar icon';
        btn.disabled = false;
        btn.style.background = '#065F46';
        btn.style.color = '#6EE7B7';
        btn.style.borderColor = '#10B981';
        showToast('✅ Job captured.');

        setTimeout(() => resetButtonState(btn), 4000);
      });
    });

    fab.appendChild(btn);
    document.body.appendChild(fab);
    console.log('[RR] orange button injected');
  }

  function ensureButton() {
    if (!isJobPage()) return;
    const btn = document.getElementById('rr-fab');
    if (!btn || !document.body.contains(btn)) {
      injectButton();
    }
  }

  function scheduleReinject() {
    if (rrReinjectTimer) clearTimeout(rrReinjectTimer);

    cleanup();

    setTimeout(ensureButton, 500);
    setTimeout(ensureButton, 1200);
    setTimeout(ensureButton, 2200);
    setTimeout(ensureButton, 3500);

    rrReinjectTimer = setTimeout(() => {
      ensureButton();
    }, 4500);
  }

  function handleRouteChange() {
    const currentUrl = window.location.href;
    if (currentUrl === rrLastUrl) return;
    rrLastUrl = currentUrl;
    console.log('[RR] route change detected:', currentUrl);
    scheduleReinject();
  }

  function patchHistory() {
    const originalPushState = history.pushState;
    const originalReplaceState = history.replaceState;

    history.pushState = function () {
      const result = originalPushState.apply(this, arguments);
      setTimeout(handleRouteChange, 50);
      return result;
    };

    history.replaceState = function () {
      const result = originalReplaceState.apply(this, arguments);
      setTimeout(handleRouteChange, 50);
      return result;
    };

    window.addEventListener('popstate', () => {
      setTimeout(handleRouteChange, 50);
    });
  }

  function init() {
    console.log('[RR] init called');
    patchHistory();
    scheduleReinject();

    const observer = new MutationObserver(function () {
      handleRouteChange();
      if (isJobPage()) {
        ensureButton();
      }
    });

    if (document.body) {
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: false
      });
    }

    if (rrHeartbeat) clearInterval(rrHeartbeat);
    rrHeartbeat = setInterval(function () {
      handleRouteChange();
      if (isJobPage()) {
        ensureButton();
      }
    }, 2000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    setTimeout(init, 100);
  }

})();