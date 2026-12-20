// =========================================================================
// 01-security.js - Anti-XSS, Anti-Prototype Pollution, URL Guard & Fast Splash
// =========================================================================
(function hardenRuntimeSecurity() {
    try {
        // Prevent clickjacking / unauthorized iframe embedding
        if (window.top !== window.self) {
            window.top.location = window.self.location;
        }

        // Prevent dangerous inline javascript: / vbscript: / data:text/html execution via dynamic attributes
        const origSetAttribute = Element.prototype.setAttribute;
        Element.prototype.setAttribute = function (name, value) {
            const attrName = String(name || '').toLowerCase();
            const attrVal = String(value || '').trim();
            if (attrName.startsWith('on')) return;
            if ((attrName === 'href' || attrName === 'src' || attrName === 'action' || attrName === 'formaction') && /^(javascript|vbscript|data:text\/html):/i.test(attrVal)) {
                return;
            }
            return origSetAttribute.call(this, name, value);
        };

        // Guard innerHTML assignments against malicious <script>, onerror, onload, javascript: payloads
        const rawInnerHTMLDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
        if (rawInnerHTMLDesc && rawInnerHTMLDesc.set) {
            Object.defineProperty(Element.prototype, 'innerHTML', {
                set: function (val) {
                    if (typeof val === 'string') {
                        const cleaned = val
                            .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
                            .replace(/\son\w+\s*=\s*["'][^"']*["']/gi, '')
                            .replace(/\son\w+\s*=\s*[^\s>]+/gi, '')
                            .replace(/(href|src|action)\s*=\s*["']\s*(javascript|vbscript|data:text\/html):[^"']*["']/gi, '$1="#"');
                        return rawInnerHTMLDesc.set.call(this, cleaned);
                    }
                    return rawInnerHTMLDesc.set.call(this, val);
                },
                get: rawInnerHTMLDesc.get
            });
        }

        // Block prototype pollution attempts on Object.prototype
        Object.defineProperty(Object.prototype, '__proto__', {
            configurable: false
        });

        window.addEventListener('securitypolicyviolation', () => {});
    } catch (e) {}
})();

// Fast 250ms Splash Screen Dismiss & Fresh Cache Handler
(function enforceFastSplashAndFreshData() {
    const hideSplashFast = () => {
        const splashSelectors = ['#splashScreen', '#zynqraSplash', '.splash-screen', '#appLoader'];
        splashSelectors.forEach(sel => {
            const el = document.querySelector(sel);
            if (el) {
                el.style.transition = 'opacity 0.15s ease';
                el.style.opacity = '0';
                setTimeout(() => {
                    el.style.display = 'none';
                    el.classList.add('hidden');
                }, 150);
            }
        });
    };
    setTimeout(hideSplashFast, 250);
    window.addEventListener('load', () => setTimeout(hideSplashFast, 100));

    try {
        if ('caches' in window) {
            caches.keys().then(names => {
                names.forEach(name => caches.delete(name));
            }).catch(() => {});
        }
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.getRegistrations().then(regs => {
                regs.forEach(reg => reg.update().catch(() => {}));
            }).catch(() => {});
        }
    } catch (e) {}
})();

// Unified Hardened Anti-XSS Sanitizer
function sanitizeHTML(str) {
    if (str === null || str === undefined) return '';
    const div = document.createElement('div');
    div.textContent = String(str);
    return div.innerHTML
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/`/g, '&#96;')
        .replace(/javascript:/gi, '')
        .replace(/vbscript:/gi, '')
        .replace(/data:text\/html/gi, '')
        .replace(/on\w+\s*=/gi, '')
        .replace(/eval\s*\(/gi, '')
        .replace(/Function\s*\(/gi, '')
        .replace(/document\.cookie/gi, '')
        .replace(/document\.domain/gi, '');
}
window.sanitizeHTML = sanitizeHTML;

function escapeAttr(str) {
    return sanitizeHTML(str).replace(/\\/g, '&#92;');
}

function isSafeFirestoreId(id) {
    return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
}

function isSafeEmail(email) {
    return typeof email === 'string' && /^[^\s@<>'"`]+@[^\s@<>'"`]+\.[^\s@<>'"`]+$/.test(email.trim());
}

function isSafeMediaUrl(url) {
    if (!url || typeof url !== 'string') return false;
    const trimmed = url.trim();
    if (/^(javascript|data|vbscript|file|blob:javascript):/i.test(trimmed)) return false;
    return trimmed.startsWith('blob:') || trimmed.startsWith('https://') || trimmed.startsWith('http://');
}

function safeUrl(url, fallback = '') {
    return isSafeMediaUrl(url) ? url.trim() : fallback;
}

