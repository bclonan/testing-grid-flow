// Security utilities: XSS prevention, SQL injection prevention, rate limiting
// Usage: import { escapeHtml, RateLimiter } from '@runtime-grid/core';

/**
 * XSS Prevention - Escapes HTML special characters
 */
export function escapeHtml(str) {
    const map = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    };

    return String(str || '').replace(/[&<>"']/g, c => map[c]);
}

export function sanitizeJson(obj) {
    if (typeof obj === 'string') {
        return escapeHtml(obj);
    }

    if (typeof obj === 'object' && obj !== null) {
        if (Array.isArray(obj)) {
            return obj.map(sanitizeJson);
        }

        const sanitized = {};
        for (const [key, value] of Object.entries(obj)) {
            sanitized[key] = sanitizeJson(value);
        }
        return sanitized;
    }

    return obj;
}

/**
 * SQL Injection Prevention - UUID validation
 */
export function validateUuid(uuid) {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    return uuidRegex.test(uuid);
}

export function validateStatus(status) {
    const validStatuses = ['pending', 'processing', 'needs_review', 'approved', 'rejected', 'completed', 'failed'];
    return validStatuses.includes(status?.toLowerCase());
}

/**
 * Template Rendering with XSS Prevention
 */
export function renderTemplate(template, variables) {
    return String(template || '').replace(/{{\s*([\w.]+)\s*}}|{([\w.]+)}/g, (_, doubleKey, singleKey) => {
        const key = doubleKey || singleKey;
        const value = key.split('.').reduce((acc, part) => acc?.[part], variables);
        return value == null ? '' : escapeHtml(String(value));
    });
}

/**
 * Rate Limiting - Simple in-memory rate limiter
 */
export class RateLimiter {
    constructor(maxRequests = 100, windowMs = 60000) {
        this.maxRequests = maxRequests;
        this.windowMs = windowMs;
        this.requests = new Map();
    }

    isAllowed(key) {
        const now = Date.now();
        const userRequests = this.requests.get(key) || [];

        // Remove old requests outside window
        const recentRequests = userRequests.filter(time => now - time < this.windowMs);

        if (recentRequests.length >= this.maxRequests) {
            return false;
        }

        recentRequests.push(now);
        this.requests.set(key, recentRequests);

        return true;
    }

    createMiddleware(keyFn = (req) => req.ip) {
        return (req, res, next) => {
            const key = keyFn(req);

            if (!this.isAllowed(key)) {
                return res.status(429).json({
                    error: 'Too many requests',
                    retryAfter: Math.ceil(this.windowMs / 1000)
                });
            }

            next();
        };
    }

    cleanup() {
        const now = Date.now();
        for (const [key, times] of this.requests.entries()) {
            const recent = times.filter(t => now - t < this.windowMs);
            if (recent.length === 0) {
                this.requests.delete(key);
            } else {
                this.requests.set(key, recent);
            }
        }
    }
}
