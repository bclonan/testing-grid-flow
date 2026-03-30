// Enhanced logging with structured logging support
// Usage: import { Logger, createRequestLogger } from '@runtime-grid/core';

export const LOG_LEVELS = {
    DEBUG: 0,
    INFO: 1,
    WARN: 2,
    ERROR: 3
};

const LOG_LEVEL_NAMES = Object.keys(LOG_LEVELS).reduce((acc, name) => {
    acc[LOG_LEVELS[name]] = name;
    return acc;
}, {});

export class Logger {
    constructor(name, level = LOG_LEVELS.INFO) {
        this.name = name;
        this.level = level;
        this.minLevel = level;
    }

    debug(message, data = {}) {
        if (this.level <= LOG_LEVELS.DEBUG) {
            this._log('DEBUG', message, data);
        }
    }

    info(message, data = {}) {
        if (this.level <= LOG_LEVELS.INFO) {
            this._log('INFO', message, data);
        }
    }

    warn(message, data = {}) {
        if (this.level <= LOG_LEVELS.WARN) {
            this._log('WARN', message, data);
        }
    }

    error(message, error = {}) {
        if (this.level <= LOG_LEVELS.ERROR) {
            if (error instanceof Error) {
                this._log('ERROR', message, {
                    message: error.message,
                    stack: error.stack.split('\n').slice(0, 3).join('\n')
                });
            } else if (typeof error === 'object') {
                this._log('ERROR', message, error);
            } else {
                this._log('ERROR', message, { error });
            }
        }
    }

    _log(level, message, data) {
        const timestamp = new Date().toISOString();
        const output = {
            timestamp,
            level,
            logger: this.name,
            message,
            ...data
        };

        const logEntry = `[${timestamp}] [${this.name}] ${level}: ${message}`;
        const logData = Object.keys(data).length > 0 ? JSON.stringify(data, null, 2) : '';

        if (level === 'ERROR' || level === 'WARN') {
            console.error(logEntry);
            if (logData) console.error(logData);
        } else {
            console.log(logEntry);
            if (logData) console.log(logData);
        }
    }

    time(label) {
        return console.time(label);
    }

    timeEnd(label) {
        return console.timeEnd(label);
    }

    setLevel(level) {
        this.level = level;
    }
}

/**
 * Express middleware for request logging
 */
export function createRequestLogger() {
    const logger = new Logger('HTTP');

    return (req, res, next) => {
        const start = Date.now();
        const requestId = req.headers['x-request-id'] || `${Date.now()}-${Math.random()}`;

        // Log request start
        logger.info(`${req.method} ${req.path}`, {
            requestId,
            ip: req.ip,
            userAgent: req.headers['user-agent']?.substring(0, 50)
        });

        // Capture response
        res.on('finish', () => {
            const duration = Date.now() - start;
            const level = res.statusCode >= 400 ? 'warn' : 'info';

            logger[level](`${req.method} ${req.path} ${res.statusCode}`, {
                requestId,
                statusCode: res.statusCode,
                durationMs: duration,
                contentLength: res.get('content-length')
            });
        });

        res.on('error', (err) => {
            logger.error(`${req.method} ${req.path} error`, {
                requestId,
                error: err.message
            });
        });

        next();
    };
}

/**
 * Performance logging decorator
 */
export function logPerformance(logger, label) {
    return (target, propertyKey, descriptor) => {
        const originalMethod = descriptor.value;

        descriptor.value = async function (...args) {
            const start = Date.now();
            try {
                const result = await originalMethod.apply(this, args);
                const duration = Date.now() - start;

                if (duration > 1000) {
                    logger.warn(`${label} took ${duration}ms`, { label, durationMs: duration });
                } else {
                    logger.debug(`${label} completed in ${duration}ms`, { label, durationMs: duration });
                }

                return result;
            } catch (error) {
                const duration = Date.now() - start;
                logger.error(`${label} failed after ${duration}ms`, error);
                throw error;
            }
        };

        return descriptor;
    };
}

export const createLogger = (name) => new Logger(name, LOG_LEVELS.INFO);
