// Error handling: Custom error classes and error handling middleware
// Usage: import { asyncHandler, NotFoundError, createErrorHandler } from '@runtime-grid/core';

export class AppError extends Error {
    constructor(message, statusCode = 500, details = {}) {
        super(message);
        this.statusCode = statusCode;
        this.details = details;
        this.name = this.constructor.name;
        Error.captureStackTrace(this, this.constructor);
    }
}

export class ValidationError extends AppError {
    constructor(message, details = {}) {
        super(message, 400, details);
        this.name = 'ValidationError';
    }
}

export class NotFoundError extends AppError {
    constructor(resource, id) {
        super(`${resource} not found: ${id}`, 404, { resource, id });
        this.name = 'NotFoundError';
    }
}

export class ConflictError extends AppError {
    constructor(message, details = {}) {
        super(message, 409, details);
        this.name = 'ConflictError';
    }
}

export class UnauthorizedError extends AppError {
    constructor(message = 'Unauthorized') {
        super(message, 401, {});
        this.name = 'UnauthorizedError';
    }
}

export class ForbiddenError extends AppError {
    constructor(message = 'Forbidden') {
        super(message, 403, {});
        this.name = 'ForbiddenError';
    }
}

/**
 * Express error handler middleware
 * Place after all routes: app.use(createErrorHandler());
 */
export function createErrorHandler() {
    return (err, req, res, next) => {
        const statusCode = err.statusCode || 500;
        const response = {
            error: err.message,
            type: err.name || 'InternalServerError'
        };

        if (err.details && Object.keys(err.details).length > 0) {
            response.details = err.details;
        }

        // Log errors
        if (statusCode === 500) {
            console.error('❌ Unhandled error:', {
                error: err.message,
                stack: err.stack,
                path: req.path,
                method: req.method
            });
        } else {
            console.warn(`⚠️ ${statusCode} ${err.name}:`, {
                message: err.message,
                path: req.path,
                method: req.method
            });
        }

        res.status(statusCode).json(response);
    };
}

/**
 * Wrap async route handlers to catch Promise rejections
 * Usage: app.get('/route', asyncHandler(async (req, res) => { ... }))
 */
export function asyncHandler(fn) {
    return (req, res, next) => {
        Promise.resolve(fn(req, res, next)).catch(next);
    };
}

/**
 * Middleware to ensure proper error context
 */
export function errorContextMiddleware(req, res, next) {
    // Add error context to request
    req.errorContext = {
        requestId: req.headers['x-request-id'] || `req-${Date.now()}-${Math.random()}`,
        userId: req.user?.id,
        path: req.path,
        method: req.method
    };

    next();
}
