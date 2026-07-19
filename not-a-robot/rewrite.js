(function() {
  // ==========================================
  // 1. Helper function to rewrite URL strings
  // ==========================================
  function rewriteUrl(url) {
    if (typeof url !== 'string') return url;
    
    // Clean up wrapping quotes if pulled out of CSS url()
    const trimmed = url.trim().replace(/^['"]|['"]$/g, '');
    
    let rewritten = trimmed;
    if (trimmed.startsWith('/not-a-robot/')) {
      rewritten = './' + trimmed.slice('/not-a-robot/'.length);
    } else if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
      rewritten = '.' + trimmed;
    }

    // Put quotes back if this was a CSS string item
    if (trimmed !== url) {
      const quote = url.trim()[0];
      return quote + rewritten + quote;
    }
    return rewritten;
  }

  // Helper to rewrite CSS text strings containing url(...)
  function fixCssText(cssText) {
    return cssText.replace(/url\(\s*([^\)]+)\s*\)/g, (match, urlValue) => {
      return `url(${rewriteUrl(urlValue)})`;
    });
  }

  // ==========================================
  // 2. Stylesheet Rule Patching (Crucial for rendering)
  // ==========================================
  function fixStyleSheets() {
    for (let sheet of document.styleSheets) {
      try {
        if (sheet.cssRules) {
          processRules(sheet.cssRules);
        }
      } catch (e) {
        // Safe-catch for cross-origin stylesheets that block script read/writes
      }
    }
  }

  function processRules(rules) {
    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i];
      
      // Handle Font Face rules
      if (rule.type === CSSRule.FONT_FACE_RULE || rule.constructor.name === 'CSSFontFaceRule') {
        const src = rule.style.getPropertyValue('src');
        if (src) {
          const fixedSrc = fixCssText(src);
          if (fixedSrc !== src) {
            rule.style.setProperty('src', fixedSrc);
          }
        }
      } 
      // Recurse into media queries or supports wrappers
      else if (rule.type === CSSRule.MEDIA_RULE || rule.type === CSSRule.SUPPORTS_RULE) {
        if (rule.cssRules) {
          processRules(rule.cssRules);
        }
      } 
      // Handle standard elements with url background images
      else if (rule.style) {
        ['background', 'background-image'].forEach(prop => {
          const val = rule.style.getPropertyValue(prop);
          if (val) {
            const fixedVal = fixCssText(val);
            if (fixedVal !== val) {
              rule.style.setProperty(prop, fixedVal);
            }
          }
        });
      }
    }
  }

  function fixStyleElement(element) {
    if (element.tagName === 'STYLE' && element.textContent) {
      const fixed = fixCssText(element.textContent);
      if (fixed !== element.textContent) {
        element.textContent = fixed;
      }
    }
  }

  // ==========================================
  // 3. Element Scanning Logic (DOM)
  // ==========================================
  const attributesToScan = ['src', 'href', 'data-src', 'data-href'];

  function fixElementPath(element) {
    if (!element.getAttribute) return;

    attributesToScan.forEach(attr => {
      const rawValue = element.getAttribute(attr);
      if (rawValue) {
        const newValue = rewriteUrl(rawValue);
        if (newValue !== rawValue) {
          element.setAttribute(attr, newValue);
        }
      }
    });

    fixStyleElement(element);

    // If it's a link to a stylesheet, monitor when it finishes loading to rewrite its rules
    if (element.tagName === 'LINK' && element.getAttribute('rel') === 'stylesheet') {
      element.addEventListener('load', fixStyleSheets);
    }
  }

  // Run initial DOM scan
  document.querySelectorAll('*').forEach(fixElementPath);
  fixStyleSheets();

  // Watch for dynamic DOM and attribute additions globally
  const observer = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      mutation.addedNodes.forEach((node) => {
        if (node.nodeType === Node.ELEMENT_NODE) {
          fixElementPath(node);
          node.querySelectorAll('*').forEach(fixElementPath);
        }
      });
      if (mutation.type === 'attributes' && attributesToScan.includes(mutation.attributeName)) {
        fixElementPath(mutation.target);
      }
    });
    // Trigger stylesheet run on mutations as dynamic styles might have loaded
    fixStyleSheets();
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: attributesToScan
  });

  // Periodically sweep stylesheets for a brief window on startup to catch late-renders
  const startupInterval = setInterval(fixStyleSheets, 250);
  setTimeout(() => clearInterval(startupInterval), 5000);

  // ==========================================
  // 4. Network Request Interception (JS APIs)
  // ==========================================
  if (window.fetch) {
    const originalFetch = window.fetch;
    window.fetch = function(input, init) {
      if (typeof input === 'string') {
        input = rewriteUrl(input);
      } else if (input instanceof Request) {
        const newUrl = rewriteUrl(input.url);
        if (newUrl !== input.url) {
          input = new Request(newUrl, input);
        }
      } else if (input instanceof URL) {
        const relativePath = rewriteUrl(input.pathname + input.search + input.hash);
        input = new URL(relativePath, window.location.href);
      }
      return originalFetch.call(this, input, init);
    };
  }

  if (window.XMLHttpRequest) {
    const originalOpen = window.XMLHttpRequest.prototype.open;
    window.XMLHttpRequest.prototype.open = function(method, url, ...args) {
      if (typeof url === 'string') {
        url = rewriteUrl(url);
      } else if (url instanceof URL) {
        const relativePath = rewriteUrl(url.pathname + url.search + url.hash);
        url = new URL(relativePath, window.location.href);
      }
      return originalOpen.call(this, method, url, ...args);
    };
  }
})();